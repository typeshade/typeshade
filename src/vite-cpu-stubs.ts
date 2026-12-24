// Implements: Rule 11.11 (docs/language-design.md; traced in reqs/).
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

const normalized = (path: string): string => path.replace(/\\/g, '/');

export function resolveCpuStub(
  directory: string,
  source: string,
  importer: string | undefined,
): string | undefined {
  if (importer === undefined || !source.startsWith('.')) return undefined;
  const from = normalized(importer.split('?')[0] ?? importer);
  if (!from.startsWith(directory)) return undefined;
  const parts = from.split('/').slice(0, -1);
  for (const part of source.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  const target = parts.join('/').replace(/\.[cm]?[jt]s$/, '');
  if (!target.startsWith(directory)) return undefined;
  const name = target.slice(directory.length);
  return Object.hasOwn(CPU_STUBS, name) ? `${PREFIX}${name}` : undefined;
}

export function cpuStubText(id: string): string | undefined {
  return id.startsWith(PREFIX) ? CPU_STUBS[id.slice(PREFIX.length)] : undefined;
}
