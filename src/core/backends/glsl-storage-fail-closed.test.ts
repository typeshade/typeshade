import { describe, it, expect } from 'vitest';
import {
  emitGlslModule,
  UnsupportedFeatureError,
  type ShaderType,
  type StructDecl,
} from 'typeshade';
import { vec2fT, f32T, u32T, structT } from 'typeshade/core/ir';
import { varref } from '../testing/glsl-uniform-module.js';
import { residualMod, storageOf } from '../testing/glsl-storage-fixtures.js';

describe('glsl-es300 — storage emulation fails closed on the shapes it does not lower', () => {
  it('a NON-ARRAY storage binding still fails closed (named, with the supported shapes)', () => {
    const Blob: StructDecl = { name: 'Blob', fields: [{ name: 'a', type: vec2fT }] };
    const m = residualMod(storageOf('blob', structT('Blob')), [Blob]);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'blob'[\s\S]*array<f32>/);
  });

  it('an UNSUPPORTED element still fails closed, and the message now lists the integer shapes', () => {
    const arrBool = { kind: 'array', elem: { kind: 'scalar', scalar: 'bool' } } as ShaderType;
    const m = residualMod(storageOf('flag_data', arrBool));
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'flag_data'[\s\S]*array<u32>, array<i32>/);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/array<vecN<u32>>, array<vecN<i32>>/);
  });

  it('a whole-struct element read (no .field) still fails closed, naming the binding', () => {
    const Seg: StructDecl = { name: 'Seg', fields: [{ name: 'a', type: vec2fT }] };
    const arrSeg = { kind: 'array', elem: structT('Seg') } as ShaderType;
    const m = residualMod(
      storageOf('segs', arrSeg),
      [Seg],
      [
        {
          s: 'var',
          name: 'e',
          type: structT('Seg'),
          init: {
            op: 'index',
            type: structT('Seg'),
            base: varref('segs', arrSeg),
            idx: { op: 'lit', type: u32T, value: 0 },
          },
        },
        {
          s: 'assign',
          target: { op: 'member', type: vec2fT, base: varref('e', structT('Seg')), field: 'a' },
          expr: { op: 'construct', type: vec2fT, args: [{ op: 'lit', type: f32T, value: 0 }] },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'segs\[i\]'/);
  });

  it('a mat / vec<u32> struct field fails closed ON ACCESS, naming the field', () => {
    const Motion: StructDecl = {
      name: 'Motion',
      fields: [
        { name: 'w', type: f32T },
        { name: 'vel', type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType },
      ],
    };
    const arrMotion = { kind: 'array', elem: structT('Motion') } as ShaderType;
    const m = residualMod(
      storageOf('motions', arrMotion),
      [Motion],
      [
        {
          s: 'let',
          name: 'v',
          expr: {
            op: 'member',
            type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType,
            base: {
              op: 'index',
              type: structT('Motion'),
              base: varref('motions', arrMotion),
              idx: { op: 'lit', type: u32T, value: 0 },
            },
            field: 'vel',
          },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'vel'[\s\S]*not supported/);
  });

  it('a mat / vec<u32> struct field that no body reads does not fail closed', () => {
    const Motion: StructDecl = {
      name: 'Motion',
      fields: [
        { name: 'w', type: f32T },
        { name: 'vel', type: { kind: 'vec', elem: 'u32', n: 2 } as ShaderType },
      ],
    };
    const arrMotion = { kind: 'array', elem: structT('Motion') } as ShaderType;
    const m = residualMod(storageOf('motions', arrMotion), [Motion]);
    expect(() => emitGlslModule(m, 'fragment')).not.toThrow();
  });

  it('a read_write storage binding fails closed at declaration (the emulation is gather-only)', () => {
    const arr = { kind: 'array', elem: f32T } as ShaderType;
    const m = residualMod(
      { ...storageOf('accum', arr), access: 'read_write' },
      [],
      [
        {
          s: 'assign',
          target: {
            op: 'index',
            type: f32T,
            base: varref('accum', arr),
            idx: { op: 'lit', type: u32T, value: 0 },
          },
          expr: { op: 'lit', type: f32T, value: 1 },
        },
      ],
    );
    expect(() => emitGlslModule(m, 'fragment')).toThrow(UnsupportedFeatureError);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/'accum'[\s\S]*read-only \(gather\)/);
  });
});
