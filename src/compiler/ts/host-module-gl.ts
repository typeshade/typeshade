import type { FaceExport } from './host-face-contracts.js';

const MARK = '\u0000gl:';

const MARKED = /"\\u0000gl:(g\d+)"/g;

export interface GlSplit {
  readonly exports: readonly FaceExport[];
  readonly texts: ReadonlyMap<string, string>;
}

export function splitGlsl(exports: readonly FaceExport[]): GlSplit {
  const texts = new Map<string, string>();
  const hold = (text: unknown): unknown => {
    if (typeof text !== 'string') return text;
    const key = `g${texts.size}`;
    texts.set(key, text);
    return `${MARK}${key}`;
  };
  const split = exports.map((e): FaceExport => {
    if (e.kind === 'kernel' && e.face.gl !== undefined)
      return {
        ...e,
        face: {
          ...e.face,
          gl: {
            ...e.face.gl,
            loops: e.face.gl.loops.map((l) => ({ ...l, glsl: hold(l.glsl) as string })),
          },
        },
      };
    if (e.kind === 'fragment' && e.entry.gl !== undefined)
      return {
        ...e,
        entry: { ...e.entry, gl: { ...e.entry.gl, frag: hold(e.entry.gl.frag) as string } },
      };
    return e;
  });
  return { exports: split, texts };
}

export function jsonWithGlsl(value: unknown): string {
  return JSON.stringify(value).replace(MARKED, '{load:__ts_gl,key:"$1"}');
}

export function glModuleText(texts: ReadonlyMap<string, string>): string {
  return [...texts]
    .map(([key, text]) => `export const ${key} = ${JSON.stringify(text)};\n`)
    .join('');
}

export function glLoaderLines(specifier: string): string[] {
  return [
    'let __ts_glp;',
    `const __ts_gl = () => (__ts_glp ??= import(${JSON.stringify(specifier)}));`,
  ];
}
