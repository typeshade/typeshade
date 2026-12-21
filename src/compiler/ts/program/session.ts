import { API } from 'typescript/sync';
import {
  isCallbackFailure,
  isTransportFailure,
  TypeScriptProcessLost,
} from './transport-failure.js';

let open: API | undefined;

export function withSharedApi<T>(use: (api: API) => T): T {
  const api = (open ??= new API());
  try {
    return use(api);
  } catch (error) {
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
  return open === api;
}

function abandon(api: API): void {
  if (open !== api) return;
  open = undefined;
  try {
    api.close();
  } catch {
    return;
  }
}
