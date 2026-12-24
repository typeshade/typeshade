// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { ownImport } from './vite-own-import.js';

const PREFIX = '\0typeshade-no-cpu:';

const REFUSAL = 'the cpu tier is not in this build';

const refusing = (...names: string[]): string =>
  names
    .map((n) => `export const ${n} = () => { throw new Error(${JSON.stringify(REFUSAL)}); };`)
    .join('\n');

export const CPU_STUBS: Readonly<Record<string, string>> = {
  'rhi/cpu': refusing('cpuDevice', 'holdValue', 'decode', 'encode'),
  'rhi/cpu/format': 'export const FORMATS = {};',
  'rhi/cpu/mipmaps': refusing('cpuMipmapPlan', 'cpuMipmaps'),
  'core/cpu-in-build': 'export const CPU_IN_BUILD = false;',
};

export function resolveCpuStub(
  directory: string,
  source: string,
  importer: string | undefined,
): string | undefined {
  const name = ownImport(directory, source, importer);
  return name !== undefined && Object.hasOwn(CPU_STUBS, name) ? `${PREFIX}${name}` : undefined;
}

export function cpuStubText(id: string): string | undefined {
  return id.startsWith(PREFIX) ? CPU_STUBS[id.slice(PREFIX.length)] : undefined;
}
