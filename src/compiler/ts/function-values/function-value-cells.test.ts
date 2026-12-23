// Verifies: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { compileModule } from '../../../core/oracle.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';

function agrees(source: string, expected: number[]) {
  const { result } = bothTake(`"use typeshade";\n${source}`);
  for (const run of [compileModule, compileModuleJs])
    expect(run(result.module).fns.fs!(), run.name).toEqual(expected);
  return result;
}

describe('a by-reference capture lives in a cell (proposal 0162, D5)', () => {
  it('counts in each function value its maker returned', () => {
    agrees(
      `function mk(): () => f32 { let n = 0.; const next = (): f32 => { n += 1.; return n; }; return next; }
@fragment export function fs(): vec4 { const a = mk(); const b = mk(); const t = a() + a() + b(); return vec4(a(), b(), t, 1.); }`,
      [3, 2, 4, 1],
    );
  });
  it('reads a variable that the enclosing body writes after the value exists', () => {
    agrees(
      `function w(): f32 { let k = 1.; const f = (a: f32): f32 => a * k; const g = f; k = 3.; return g(2.); }
@fragment export function fs(): vec4 { return vec4(w(), 0., 0., 1.); }`,
      [6, 0, 0, 1],
    );
  });
  it('shares one variable between two function values', () => {
    agrees(
      `function pair(): f32 { let n = 0.; const up = (): f32 => { n += 2.; return n; }; const read = (): f32 => n; const u = up; const r = read; const t = u() + u(); return r() + t * 0.; }
@fragment export function fs(): vec4 { return vec4(pair(), 0., 0., 1.); }`,
      [4, 0, 0, 1],
    );
  });
  it('writes an object through a function value', () => {
    agrees(
      `interface P { x: f32 }
function mk(): () => f32 { const p: P = { x: 1. }; const bump = (): f32 => { p.x += 1.; return p.x; }; return bump; }
@fragment export function fs(): vec4 { const a = mk(); const t = a(); return vec4(a(), t, 0., 1.); }`,
      [3, 2, 0, 1],
    );
  });
  it('holds a function value of its own signature', () => {
    agrees(
      `function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function after(k: f32): (a: f32) => f32 { const g = k > 1. ? sq : neg; const h = (a: f32): f32 => g(a) + k; return h; }
@fragment export function fs(): vec4 { return vec4(after(2.)(3.), after(0.)(3.), 0., 1.); }`,
      [11, -3, 0, 1],
    );
  });
  it('holds a parameter that the function value writes', () => {
    agrees(
      `function mk(start: f32): () => f32 { const next = (): f32 => { start += 1.; return start; }; return next; }
@fragment export function fs(): vec4 { const a = mk(10.); const t = a(); return vec4(a(), t, mk(1.)(), 1.); }`,
      [12, 11, 2, 1],
    );
  });
  it('holds a vector that the function value writes', () => {
    agrees(
      `function mk(): () => f32 { let v = vec2(1., 2.); const next = (): f32 => { v.x += 1.; v = v + vec2(0., 1.); return v.x + v.y; }; return next; }
@fragment export function fs(): vec4 { const a = mk(); const t = a(); return vec4(a(), t, 0., 1.); }`,
      [7, 5, 0, 1],
    );
  });
  it('reads a function value that the enclosing body replaces after the closure exists', () => {
    agrees(
      `function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function w(): f32 { let g = sq; const h = (a: f32): f32 => g(a) + 1.; const k = h; g = neg; return k(3.); }
@fragment export function fs(): vec4 { return vec4(w(), 0., 0., 1.); }`,
      [-2, 0, 0, 1],
    );
  });
  it('writes an object by an alias of it', () => {
    agrees(
      `interface P { x: f32 }
function mk(): () => f32 { const p: P = { x: 1. }; const q = p; q.x = 5.; const read = (): f32 => p.x; return read; }
@fragment export function fs(): vec4 { return vec4(mk()(), 0., 0., 1.); }`,
      [5, 0, 0, 1],
    );
  });
  it('counts the cells that a function called in a counted loop creates', () => {
    agrees(
      `function mk(): () => f32 { let n = 0.; const next = (): f32 => { n += 1.; return n; }; return next; }
function once(): f32 { const a = mk(); return a(); }
@fragment export function fs(): vec4 { let s = 0.; for (let i = 0; i < 3; i++) { s += once(); } return vec4(s, 0., 0., 1.); }`,
      [3, 0, 0, 1],
    );
  });
  it('counts the cells that a counted loop creates', () => {
    agrees(
      `function mk(): () => f32 { let n = 0.; const next = (): f32 => { n += 1.; return n; }; return next; }
@fragment export function fs(): vec4 { let s = 0.; for (let i = 0; i < 3; i++) { const a = mk(); s += a(); } return vec4(s, 0., 0., 1.); }`,
      [3, 0, 0, 1],
    );
  });
  it('refuses a cell that a while loop creates, as not supported yet', () => {
    bothRefuse(
      `"use typeshade";
function mk(): () => f32 { let n = 0.; const next = (): f32 => { n += 1.; return n; }; return next; }
@fragment export function fs(): vec4 { let s = 0.; let i = 0; while (i < 3) { const a = mk(); s += a(); i++; } return vec4(s, 0., 0., 1.); }`,
      'TS8099',
      'This function value holds a variable in a cell, and a loop (or a function that a loop calls) creates cells without a count the compiler knows: that is not supported yet (change 0162, deviation D5: the cell of a by-reference capture). Create the function value outside the loop, or pass the variable as an argument.',
    );
  });
});
