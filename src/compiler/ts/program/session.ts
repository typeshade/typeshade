import { API } from 'typescript/sync';

let open: API | undefined;

export function withSharedApi<T>(use: (api: API) => T): T {
  const api = (open ??= new API());
  try {
    return use(api);
  } catch (error) {
    if (open === api && !answers(api)) abandon(api);
    throw error;
  }
}

export function isSharedApi(api: API): boolean {
  return open === api;
}

function answers(api: API): boolean {
  try {
    api.createSourceFile('/answers.ts', '').dispose();
    return true;
  } catch {
    return false;
  }
}

function abandon(api: API): void {
  open = undefined;
  api.close();
}
