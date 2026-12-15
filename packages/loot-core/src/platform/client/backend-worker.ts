import * as connection from '#platform/client/connection';
import type { InitConfig } from '#server/main';
import { setBudgetPrecision } from '#shared/amounts';

// Keep the browser API's conversion helpers in step with the worker even
// when a failed open closes the previous file.
connection.listen('amount-precision', setBudgetPrecision);

// Starts the backend inside an already created Worker. The worker runs the
// sqlite-wasm engine, which needs nothing from the main thread (absurd-sql's
// bridge used to be installed here).
export async function startBackendWorker(
  worker: Worker,
  config: InitConfig,
): Promise<void> {
  await connection.init(worker);
  // Worker-local handler, not part of the shared Handlers union.
  await (connection.send as (name: string, args?: unknown) => Promise<unknown>)(
    'api-browser/init',
    { config },
  );
}
