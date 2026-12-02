import { compile } from '../src/compiler/ts/compile.js';
import { settleConstExprs } from '../src/core/passes/const-expr.js';
import { emitFuncs } from '../src/core/backends/wgsl.js';
const src = `"use typeshade";
function root(a: f32): f32 { return sqrt(a); }
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
function h(a: f32, b: f32): f32 { return a * b; }
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(root(-1) + band(0.25, 0.25, uv.x) + h(3e38, 10.), 0, 0, 1); }`;
const r = compile(src);
const once = settleConstExprs(r.module);
const twice = settleConstExprs(once);
console.log('idempotent', JSON.stringify(once) === JSON.stringify(twice));
console.log(emitFuncs(r.module.funcs));
