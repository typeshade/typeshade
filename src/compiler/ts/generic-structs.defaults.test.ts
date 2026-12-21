import { describe, expect, it } from 'bun:test';
import { SyntaxKind } from 'typescript/ast';
import { parseSourceFile } from './program/source-file.js';
import { genericClasses } from './generic-structs.js';

describe('the type parameters of a generic class', () => {
  it('read the default of a type parameter from defaultType', () => {
    const sourceFile = parseSourceFile(
      '/defaults.ts',
      'class Pair<T = f32, U = vec2<T>, V> { a: T; b: U; c: V; }\n',
    );
    const [first, second, third] = genericClasses(sourceFile).get('Pair')!;
    expect(first!.fallback?.kind).toBe(SyntaxKind.TypeReference);
    expect(first!.fallback?.getText(sourceFile)).toBe('f32');
    expect(second!.fallback?.getText(sourceFile)).toBe('vec2<T>');
    expect(third!.fallback).toBeUndefined();
  });
});
