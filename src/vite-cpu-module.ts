import { resolveQueryModule } from './vite-gl-module.js';

export const CPU_QUERY = /[?&]typeshade-cpu(?:&|$)/;

export function resolveCpuModule(source: string, importer: string | undefined): string | undefined {
  return resolveQueryModule(source, importer, CPU_QUERY, 'typeshade-cpu');
}
