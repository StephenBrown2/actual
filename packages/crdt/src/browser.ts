/* eslint-disable @typescript-eslint/no-explicit-any */
// Browser entry: do NOT import the CJS protobuf bundle (sync_pb.js)
// to avoid `require is not defined` at runtime. Consumers that need
// protobufs on the server should use the default (Node) entry.

export {
  merkle,
  getClock,
  setClock,
  makeClock,
  makeClientId,
  serializeClock,
  deserializeClock,
  type Clock,
  Timestamp,
} from './crdt';

// Guarded access to global proto to avoid exceptions in the browser.
export const SyncRequest = (globalThis as any).proto?.SyncRequest;
export const SyncResponse = (globalThis as any).proto?.SyncResponse;
export const Message = (globalThis as any).proto?.Message;
export const MessageEnvelope = (globalThis as any).proto?.MessageEnvelope;
export const EncryptedData = (globalThis as any).proto?.EncryptedData;

export const SyncProtoBuf = (globalThis as any).proto;
