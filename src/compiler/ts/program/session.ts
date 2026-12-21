import type { API } from 'typescript/sync';
import { CompilerNotInitialized } from './not-initialized.js';
import { openApi, type OpenedApi } from './open-api.js';
import {
  isCallbackFailure,
  isTransportFailure,
  TypeScriptProcessLost,
} from './transport-failure.js';
import { stopReactor } from './wasm-reactor.js';

let open: OpenedApi | undefined;

export function withSharedApi<T>(use: (api: API) => T): T {
  const opened = (open ??= openApi());
  const api = opened.api;
  try {
    return use(api);
  } catch (error) {
    if (opened.poisoned()) {
      abandon(api);
      stopReactor();
      throw new CompilerNotInitialized('stopped', error);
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
