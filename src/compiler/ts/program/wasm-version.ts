export const WASM_PACKAGE = '@typescript/typescript-wasip1-wasm';

export interface WasmVersions {
  readonly version: string;
  readonly typescriptVersion: string;
}

export function wasmVersionMismatch(found: WasmVersions): Error | undefined {
  if (found.version === found.typescriptVersion) return undefined;
  return new Error(
    `The TypeScript wasm build is ${found.version}, and typescript is ${found.typescriptVersion}. ` +
      `Install ${WASM_PACKAGE}@${found.typescriptVersion}.`,
  );
}

export function wasmPackageMissing(cause: unknown): Error {
  return new Error(`${WASM_PACKAGE} is not installed. Install it at the version of typescript.`, {
    cause,
  });
}

export function wasmBuildUnreadable(cause: unknown): Error {
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(
    `${WASM_PACKAGE} is installed, but its wasm build could not be read: ${detail}. ` +
      'Install the package again at the version of typescript.',
    { cause },
  );
}
