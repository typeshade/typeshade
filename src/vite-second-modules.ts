import type { HostFace, HostFaceOptions } from './compiler/ts/host-face/contracts.js';
import { CPU_QUERY, resolveCpuModule } from './vite-cpu-module.js';
import { GL_QUERY, resolveGlModule, resolveQueryModule } from './vite-gl-module.js';

export const LOAD_FORM = 'typeshade-load';
export const LOAD_FORM_WITH_NAMES = 'typeshade-load-names';
const LOAD_FORM_GL = 'typeshade-load-gl';

type SecondModule = 'gl' | 'cpu' | 'load' | 'loadNames' | 'loadGl';

const LOAD_QUERY = /[?&]typeshade-load(?:&|$)/;
const LOAD_NAMES_QUERY = /[?&]typeshade-load-names(?:&|$)/;
const LOAD_GL_QUERY = /[?&]typeshade-load-gl(?:&|$)/;

const QUERIES: readonly (readonly [SecondModule, RegExp])[] = [
  ['gl', GL_QUERY],
  ['cpu', CPU_QUERY],
  ['load', LOAD_QUERY],
  ['loadNames', LOAD_NAMES_QUERY],
  ['loadGl', LOAD_GL_QUERY],
];

export const secondModuleOf = (id: string): SecondModule | undefined =>
  QUERIES.find(([, query]) => query.test(id))?.[0];

export const resolveSecondModule = (
  source: string,
  importer: string | undefined,
): string | undefined =>
  resolveGlModule(source, importer) ??
  resolveCpuModule(source, importer) ??
  resolveQueryModule(source, importer, LOAD_QUERY, LOAD_FORM) ??
  resolveQueryModule(source, importer, LOAD_GL_QUERY, LOAD_FORM_GL);

const fileNameOf = (path: string): string => path.split('/').pop()!;

export const loadModules = (
  path: string,
): Pick<HostFaceOptions, 'loadModule' | 'loadGlModule'> => ({
  loadModule: `./${fileNameOf(path)}?${LOAD_FORM}`,
  loadGlModule: `./${fileNameOf(path)}?${LOAD_FORM_GL}`,
});

export function secondModuleText(face: HostFace, module: SecondModule, path: string): string {
  switch (module) {
    case 'gl':
      return face.gl ?? 'export {};\n';
    case 'cpu':
      return face.cpu ?? 'export default () => ({});\n';
    case 'load':
      return face.load ?? `export { default } from ${JSON.stringify(`./${fileNameOf(path)}`)};\n`;
    case 'loadNames':
      return `export * from ${JSON.stringify(`./${fileNameOf(path)}`)};\nexport { default } from ${JSON.stringify(`./${fileNameOf(path)}?${LOAD_FORM}`)};\n`;
    case 'loadGl':
      return face.loadGl ?? 'export default undefined;\n';
  }
}
