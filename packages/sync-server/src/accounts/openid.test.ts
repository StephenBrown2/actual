import { format } from 'node:util';

import createDebug from 'debug';
import type { Request, Response } from 'express';
import type * as OpenIdClient from 'openid-client';

import { getAccountDb } from '#account-db';
import { config } from '#load-config';
import { validateSession } from '#util/validate-user';

import {
  isValidRedirectUrl,
  loginWithOpenIdFinalize,
  loginWithOpenIdSetup,
} from './openid';

const provider = vi.hoisted(() => ({
  discover: vi.fn(),
  callback: vi.fn(),
  userinfo: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('openid-client', async importOriginal => {
  const actual = await importOriginal<typeof OpenIdClient>();
  class Client {
    redirect_uris = ['https://actual.example/openid/callback'];
    callback = provider.callback;
    userinfo = provider.userinfo;
    refresh = provider.refresh;
    authorizationUrl(params: Record<string, string>) {
      return `https://identity.example/authorize?${new URLSearchParams(params).toString()}`;
    }
  }
  return {
    ...actual,
    Issuer: {
      discover: async () => {
        await provider.discover();
        return { Client };
      },
    },
  };
});

beforeEach(() => {
  getAccountDb().mutate("DELETE FROM sessions WHERE auth_method = 'openid'");
  getAccountDb().mutate(
    'INSERT INTO auth (method, active, extra_data) VALUES (?, 1, ?)',
    [
      'openid',
      JSON.stringify({
        issuer: 'https://identity.example',
        client_id: 'client',
        client_secret: 'secret',
        server_hostname: 'https://actual.example',
      }),
    ],
  );
  provider.discover.mockReset();
  provider.callback.mockReset().mockResolvedValue({
    access_token: 'provider-token',
    claims: () => ({ iss: 'https://identity.example', sub: 'fixed-id' }),
  });
  provider.userinfo.mockReset().mockResolvedValue({
    sub: 'fixed-id',
    preferred_username: 'renamed-admin',
  });
  provider.refresh.mockReset();
});

afterEach(() => {
  const db = getAccountDb();
  db.mutate("DELETE FROM auth WHERE method = 'openid'");
  db.mutate('DELETE FROM pending_openid_requests');
  db.mutate("DELETE FROM sessions WHERE auth_method = 'openid'");
});

it.each(['', 'actual:*', 'actual-sensitive:openid'])(
  'keeps provider details behind the sensitive namespace (%s)',
  async namespaces => {
    const previous = createDebug.disable();
    createDebug.enable(namespaces);
    const debugLog = vi
      .spyOn(createDebug, 'log')
      .mockImplementation(() => undefined);
    const secret = 'private-provider-code-and-token';
    const start = await loginWithOpenIdSetup('https://actual.example');
    const state = new URL(start.url ?? '').searchParams.get('state');
    provider.callback.mockRejectedValue(new Error(secret));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const result = await loginWithOpenIdFinalize({ code: secret, state });
      expect(result.error).toBeTruthy();
      expect(log).toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
      const details = debugLog.mock.calls
        .map(args => format(...args))
        .join('\n');
      expect(details.includes(secret)).toBe(
        namespaces === 'actual-sensitive:openid',
      );
      if (namespaces === 'actual-sensitive:openid') {
        expect(details).toContain('Error:');
        expect(details).toContain('openid.test.ts:');
      }
    } finally {
      log.mockRestore();
      debugLog.mockRestore();
      createDebug.enable(previous);
    }
  },
);

describe('isValidRedirectUrl', () => {
  it.each([
    'https://actual.example',
    'https://actual.example/',
    // The desktop app's local listener and the mobile apps' URL scheme.
    'http://localhost:3010',
    'actualbudget://localhost',
  ])('accepts %s', url => {
    expect(isValidRedirectUrl(url)).toBe(true);
  });

  it.each([
    'http://actual.example',
    'https://actual.example:8443',
    'ftp://actual.example',
    'smb://localhost/share',
    'https://other.example',
    'https://actual.example@other.example',
    'not a url',
    undefined,
  ])('rejects %s', url => {
    expect(isValidRedirectUrl(url)).toBe(false);
  });

  it('accepts HTTPS for a server configured with HTTP, but not the reverse', () => {
    getAccountDb().mutate(
      "UPDATE auth SET extra_data = ? WHERE method = 'openid'",
      [JSON.stringify({ server_hostname: 'http://actual.example:5006' })],
    );

    expect(isValidRedirectUrl('http://actual.example:5006')).toBe(true);
    expect(isValidRedirectUrl('https://actual.example:5006')).toBe(true);
    expect(isValidRedirectUrl('https://actual.example')).toBe(false);
  });

  // A server configured with a plain HTTP address is often reached through a
  // proxy that adds HTTPS, on the default port of each.
  it('accepts HTTPS on the default port for a server configured with HTTP on its default port', () => {
    getAccountDb().mutate(
      "UPDATE auth SET extra_data = ? WHERE method = 'openid'",
      [JSON.stringify({ server_hostname: 'http://actual.example' })],
    );

    expect(isValidRedirectUrl('https://actual.example')).toBe(true);
    expect(isValidRedirectUrl('https://actual.example:8443')).toBe(false);
  });
});

it('tells an unreachable provider apart from unusable settings', async () => {
  provider.discover.mockRejectedValue(new Error('connect ECONNREFUSED'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  expect(await loginWithOpenIdSetup('https://actual.example')).toEqual({
    error: 'openid-provider-unreachable',
  });
  expect(
    await loginWithOpenIdFinalize({ code: 'code', state: 'state' }),
  ).toEqual({ error: 'openid-provider-unreachable' });

  // Settings the server cannot use are not the provider's doing.
  provider.discover.mockReset();
  getAccountDb().mutate(
    "UPDATE auth SET extra_data = ? WHERE method = 'openid'",
    [JSON.stringify({ issuer: 'https://identity.example' })],
  );
  expect(
    await loginWithOpenIdFinalize({ code: 'code', state: 'state' }),
  ).toEqual({ error: 'openid-setup-failed' });

  log.mockRestore();
});

it('accepts a login state only once', async () => {
  const start = await loginWithOpenIdSetup('https://actual.example');
  const state = new URL(start.url ?? '').searchParams.get('state');

  // An existing user, so that the first attempt completes the login.
  provider.userinfo.mockResolvedValue({
    sub: 'fixed-id',
    preferred_username: 'admin',
  });

  const first = await loginWithOpenIdFinalize({ code: 'code', state });
  expect(first.url).toContain('https://actual.example/openid-cb?token=');

  expect(await loginWithOpenIdFinalize({ code: 'code', state })).toEqual({
    error: 'invalid-or-expired-state',
  });
});

describe('refresh tokens', () => {
  const configGet = config.get.bind(config);
  afterEach(() => vi.restoreAllMocks());

  async function logIn() {
    const start = await loginWithOpenIdSetup('https://actual.example');
    const url = new URL(start.url ?? '');
    provider.callback.mockResolvedValue({
      access_token: 'provider-token',
      refresh_token: 'refresh-1',
      expires_at: 1,
    });
    provider.userinfo.mockResolvedValue({
      sub: 'fixed-id',
      preferred_username: 'admin',
    });
    const { url: done } = await loginWithOpenIdFinalize({
      code: 'code',
      state: url.searchParams.get('state'),
    });
    const token = new URL(done ?? '').searchParams.get('token') ?? '';
    // Expire the session so the next request has to refresh it.
    getAccountDb().mutate(
      'UPDATE sessions SET expires_at = 1 WHERE token = ?',
      [token],
    );
    return { scope: url.searchParams.get('scope'), token };
  }

  function request(token: string) {
    const res = {
      statusCode: 200,
      body: undefined as unknown,
      status(code: number) {
        res.statusCode = code;
        return res;
      },
      send(body: unknown) {
        res.body = body;
        return res;
      },
    };
    const req = { body: {}, headers: { 'x-actual-token': token } };
    return {
      req: req as unknown as Request,
      res,
      resArg: res as unknown as Response,
    };
  }

  it('asks for offline access and keeps the refresh token', async () => {
    const { scope, token } = await logIn();
    expect(scope).toBe('openid email profile offline_access');
    expect(
      getAccountDb().first(
        'SELECT refresh_token FROM sessions WHERE token = ?',
        [token],
      ),
    ).toEqual({ refresh_token: 'refresh-1' });
  });

  it('extends an expired session with the refresh token', async () => {
    const { token } = await logIn();
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    provider.refresh.mockResolvedValue({
      refresh_token: 'refresh-2',
      expires_at: expiresAt,
    });
    vi.spyOn(config, 'get').mockImplementation(key =>
      key === 'token_expiration' ? 'openid-provider' : configGet(key),
    );

    const { req, res, resArg } = request(token);
    const session = await validateSession(req, resArg);

    expect(provider.refresh).toHaveBeenCalledWith('refresh-1');
    expect(res.statusCode).toBe(200);
    expect(session?.refresh_token).toBe('refresh-2');
    expect(session?.expires_at).toBe(expiresAt);
    expect(
      getAccountDb().first(
        'SELECT expires_at, refresh_token FROM sessions WHERE token = ?',
        [token],
      ),
    ).toEqual({ expires_at: session?.expires_at, refresh_token: 'refresh-2' });
  });

  it('still rejects the session when the provider refuses the refresh', async () => {
    const { token } = await logIn();
    provider.refresh.mockRejectedValue(new Error('invalid_grant'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { req, res, resArg } = request(token);
    expect(await validateSession(req, resArg)).toBeNull();
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ status: 'error', reason: 'token-expired' });

    log.mockRestore();
  });
});
