import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { bothRefuse } from '../../../testing/both-halves.js';
import { browserLikeHost } from '../../../testing/browser-like-host.js';
import { hostFace } from '../host-face.js';
import { replaceCompilerHost } from '../program/compiler-host.js';
import { resetCompilerTransport } from '../program/init-compiler.js';

const SHADER = `"use typeshade";
export function twice(x: f32): f32 { return x * 2.; }
`;
const NOT_INITIALIZED =
  "The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile().";

let restore: () => void = () => undefined;

beforeEach(() => {
  resetCompilerTransport();
  restore = replaceCompilerHost(browserLikeHost());
});

afterEach(() => {
  restore();
  resetCompilerTransport();
});

describe('hostFace() before initCompiler() in a host with no native binary', () => {
  it('reports TS8081 in its diagnostics, as compile() and the editor do', () => {
    bothRefuse(SHADER, 'TS8081', NOT_INITIALIZED, { fileName: 'twice.shade.ts' });
    const face = hostFace(SHADER, { fileName: 'twice.shade.ts' });
    expect(face.diagnostics.map((d) => `${d.code} ${d.fileName} ${d.message}`)).toEqual([
      `TS8081 twice.shade.ts ${NOT_INITIALIZED}`,
    ]);
    expect(face.files).toEqual(['twice.shade.ts']);
    expect(face.code).toBeUndefined();
  });
});
