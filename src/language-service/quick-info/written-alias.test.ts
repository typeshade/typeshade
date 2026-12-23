import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const PROGRAM = (alias: string) =>
  `"use typeshade";\n/** My doc. */\n${alias}\nexport function f(): f32 { return 1. }\n`;

describe('the hover of a type alias is the written alias on one line', () => {
  it.each([
    ['type A = vec3', 'type A = vec3'],
    ['type A = vec2f', 'type A = vec2'],
    ['type A = vec3<i32>', 'type A = vec3i'],
    ['type A = mat3x3f', 'type A = mat3x3'],
    ['type A = array<vec2f, 3>', 'type A = array<vec2, 3>'],
    ['type A = array<vec3<f32>, 4>', 'type A = array<vec3, 4>'],
    ['type A = array<array<vec2<f32>, 2>, 4>', 'type A = array<array<vec2, 2>, 4>'],
    [
      'type A = { a: vec3<f32>; b: [vec3<f32>,mat2x2<f32>] }',
      'type A = { a: vec3; b: [vec3,mat2x2] }',
    ],
    ['type A = uniform<vec4>', 'type A = uniform<vec4>'],
    ['type A = storage<array<f32>>', 'type A = storage<array<f32>>'],
    ['type A = atomic<u32>', 'type A = atomic<u32>'],
    ['type A = number', 'type A = f32'],
    ['type A =\n  | "a"\n  | "b"', 'type A = "a" | "b"'],
    ['type A = {\n  a: f32 // x\n  /** b */\n  b: vec3\n}', 'type A = { a: f32; b: vec3 }'],
    ['type A = { number: number; u: "http://x" }', 'type A = { number: f32; u: "http://x" }'],
    ['type A = { vec2f: vec2f }', 'type A = { vec2f: vec2 }'],
    ['type A = "two  spaces"', 'type A = "two  spaces"'],
    ['type A = "( c" | "d; }"', 'type A = "( c" | "d; }"'],
    ["type A = 'vec2f' | 'number'", 'type A = "vec2f" | "number"'],
    ['type A = {a: f32; b: [f32,\n  vec3f,\n]}', 'type A = {a: f32; b: [f32, vec3]}'],
    ['type A = `vec2f ${"a"}  b`', 'type A = `vec2f ${"a"}  b`'],
    [
      'type A<T extends f32 | i32 = f32> = array<T, 4>',
      'type A<T extends f32 | i32 = f32> = array<T, 4>',
    ],
  ])('%j', (written, shown) => {
    const source = PROGRAM(written);
    const hover = bothTake(source).hover(written.slice(written.indexOf('A')));
    expect(hover).toBe(`\`\`\`ts\n${shown}\n\`\`\`\n\nMy doc.`);
  });
});
