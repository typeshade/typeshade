import { describe, expect, it } from 'bun:test';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { stageOf } from './entry-stage.js';

const SOURCE = `"use typeshade";
@vertex export function vs(): vec4 { return vec4(0.); }
@fragment export function fs(): vec4 { return vec4(1.); }
@compute([64]) export function cs(): void {}
export function helper(): f32 { return 1.; }
@vertexish export function other(): f32 { return 1.; }
`;

describe('the stage of an entry', () => {
  const file = parseSourceFile('a.ts', SOURCE);
  const stages = file.statements
    .filter(isFunctionDeclaration)
    .map((declaration) => [declaration.name?.text, stageOf(declaration, file)]);

  it('is vertex, fragment or compute for the attribute written before the function', () => {
    expect(stages.slice(0, 3)).toEqual([
      ['vs', 'vertex'],
      ['fs', 'fragment'],
      ['cs', 'compute'],
    ]);
  });

  it('is absent for a function with no stage attribute, and for a longer attribute name', () => {
    expect(stages.slice(3)).toEqual([
      ['helper', undefined],
      ['other', undefined],
    ]);
  });
});
