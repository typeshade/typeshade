import type { API } from 'typescript/sync';
import { CompilerNotInitialized, stackOverflowIn, type CompilerStop } from './not-initialized.js';
import { openApi, type OpenedApi } from './open-api.js';
import { recordReactorStop } from './reactor-stop.js';
import {
  isCallbackFailure,
  isTransportFailure,
  TypeScriptProcessLost,
} from './transport-failure.js';
import { restartReactor, type Restart } from './wasm-reactor.js';

let open: OpenedApi | undefined;

function stopAfter(error: unknown, restart: Restart): CompilerStop {
  if (stackOverflowIn(error)) return 'too-deep';
  if (restart === 'restarted') return 'failed-once';
  return restart;
}

export function withSharedApi<T>(use: (api: API) => T): T {
  const opened = (open ??= openApi());
  const api = opened.api;
  try {
    return use(api);
  } catch (error) {
    if (opened.poisoned()) {
      if (open !== opened && error instanceof CompilerNotInitialized) throw error;
      abandon(api);
      recordReactorStop(error);
      throw new CompilerNotInitialized(stopAfter(error, restartReactor()), error);
    }
    if (isCallbackFailure(error)) {
      abandon(api);
      throw error;
    }
    if (isTransportFailure(error)) {
      abandon(api);
      throw new TypeScriptProcessLost(error);
    }
    throw error;
  }
}

export function openOnSharedApi<T>(opening: (api: API) => T): T {
  try {
    return withSharedApi(opening);
  } catch (error) {
    if (!(error instanceof TypeScriptProcessLost)) throw error;
    return withSharedApi(opening);
  }
}

export function releaseOnSharedApi(api: API, release: () => void): void {
  if (!isSharedApi(api)) return;
  try {
    withSharedApi(release);
  } catch (error) {
    if (error instanceof CompilerNotInitialized || error instanceof TypeScriptProcessLost) return;
    throw error;
  }
}

export function isSharedApi(api: API): boolean {
  return open?.api === api;
}

export function abandonSharedApi(): void {
  if (open !== undefined) abandon(open.api);
}

function abandon(api: API): void {
  if (open?.api !== api) return;
  open = undefined;
  try {
    api.close();
  } catch {
    return;
  }
}
