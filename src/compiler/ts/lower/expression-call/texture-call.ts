import type { CallExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { i32T, u32T, vec2uT, vec3uT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { arraySuffix } from './array-suffix.js';
import { STORAGE_TEXTURE_NAME } from '../../../../core/ir/types/storage-texture-name.js';
import { TS_CODES } from '../../codes.js';
import { lowerGatherCall } from './gather.js';
import { lowerStorageTextureCall, lowerDepthTextureCall } from './storage-depth.js';
import { pushDiag } from '../push-diag.js';
import { vecArg, floatArg, intArg, arity, dimsArgs } from './args.js';
import { lowerMultisampledCall } from './multisampled.js';

const SAMPLED_READS: ReadonlySet<string> = new Set([
  'textureSample',
  'textureSampleLevel',
  'textureSampleBias',
  'textureSampleGrad',
]);

export function lowerTextureCall(
  id: string,
  args: readonly Expr[],
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (id === 'textureGather' || id === 'textureGatherCompare') {
    return lowerGatherCall(id, args, node, sourceFile, scope, diagnostics);
  }
  const tex = args[0];
  if (tex && tex.type.kind === 'storage-texture') {
    return lowerStorageTextureCall(id, tex.type, args, node, sourceFile, diagnostics);
  }
  if (tex && tex.type.kind === 'depth-texture') {
    return lowerDepthTextureCall(id, tex.type, args, node, sourceFile, scope, diagnostics);
  }
  if (!tex || tex.type.kind !== 'texture') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} takes a texture as its first argument.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (id === 'textureStore') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `textureStore writes a storage texture; "${authorTypeText(tex.type)}" is a sampled texture, ` +
        `which is read through a sampler and never written. Declare the binding as ` +
        `${STORAGE_TEXTURE_NAME[tex.type.dim === '3d' ? '3d' : '2d']}<"rgba8unorm", "write"> ` +
        `(or whichever format) to write to it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (tex.type.dim === '2d-ms') {
    return lowerMultisampledCall(id, tex.type, args, node, sourceFile, diagnostics);
  }
  const suffix = arraySuffix(tex.type.dim);
  const isArray = suffix !== '';
  const shown = authorTypeText(tex.type);
  const texel: ShaderType = { kind: 'vec', n: 4, elem: tex.type.elem };
  if (id === 'textureSampleCompare' || id === 'textureSampleCompareLevel') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} compares against a depth texture; "${authorTypeText(tex.type)}" is a sampled colour ` +
        `texture with no depth to compare. Declare the shadow map "texture_depth_2d" and read ` +
        `it with a "sampler_comparison".`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  if (SAMPLED_READS.has(id) && args[1]?.type.kind === 'sampler-comparison') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `${id} filters a texel through an ordinary sampler; a sampler_comparison compares a ` +
        `reference depth against the texel instead, and reads a texture_depth_2d with ` +
        `textureSampleCompare. Declare this sampler "sampler" to sample with it.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  switch (id) {
    case 'textureDimensions': {
      const out = dimsArgs(id, args, node, sourceFile, diagnostics);
      if (!out) return undefined;
      if (tex.type.dim === '1d')
        return { op: 'call', type: u32T, fn: 'textureDimensions1d', args: out };
      return tex.type.dim === '3d'
        ? { op: 'call', type: vec3uT, fn: 'textureDimensions3d', args: out }
        : { op: 'call', type: vec2uT, fn: id, args: out };
    }
    case 'textureNumSamples':
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `textureNumSamples takes a texture_multisampled_2d; a ${shown} has one sample per texel.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    case 'textureNumLayers':
      if (!isArray) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          tex.type.dim === '1d'
            ? `textureNumLayers needs a texture_2d_array; a texture_1d has no layers.`
            : tex.type.dim === 'cube'
              ? `textureNumLayers needs a texture_2d_array or a texture_cube_array; a texture_cube has six faces, not layers.`
              : tex.type.dim === '3d'
                ? `textureNumLayers needs a texture_2d_array; a texture_3d has depth, not layers: ` +
                  `textureDimensions(t).z is its slice count.`
                : `textureNumLayers needs a texture_2d_array; a plain 2D texture has no layers.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      return arity(id, args, 1, node, sourceFile, diagnostics)
        ? { op: 'call', type: u32T, fn: id, args: [...args] }
        : undefined;
    case 'textureSample':
    case 'textureSampleLevel':
    case 'textureSampleBias':
    case 'textureSampleGrad': {
      if (tex.type.elem !== 'f32') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${id} needs a float texture; ${shown} is read with ` +
            `${tex.type.dim === 'cube' || tex.type.dim === 'cube-array' ? 'textureGather' : 'textureLoad'}.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (tex.type.dim === '1d' && (id === 'textureSampleBias' || id === 'textureSampleGrad')) {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${id} has no texture_1d form on WGSL; a ${shown} is read with textureSample, ` +
            `textureSampleLevel or textureLoad.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      const base = id === 'textureSample' ? 3 : id === 'textureSampleGrad' ? 5 : 4;
      const want = isArray ? base + 1 : base;
      if (!arity(id, args, want, node, sourceFile, diagnostics)) return undefined;
      if (args[1]!.type.kind !== 'sampler') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `${id} reads through an ordinary sampler; got ${authorTypeText(args[1]!.type)}. ` +
            `Write ${id}(tex, smp, coords...) with a "sampler" binding second.`,
          TS_CODES.TYPE_MISMATCH,
        );
        return undefined;
      }
      if (
        !vecArg(id, tex.type, args[2]!, node.arguments[2]!, 'coordinate', sourceFile, diagnostics)
      )
        return undefined;
      const fn = `${id}${suffix}`;
      const out = [...args];
      if (isArray) {
        const layer = intArg(
          id,
          out[3]!,
          node.arguments[3]!,
          i32T,
          'layer',
          sourceFile,
          diagnostics,
        );
        if (!layer) return undefined;
        out[3] = layer;
      }
      if (id === 'textureSampleLevel' || id === 'textureSampleBias') {
        const k = isArray ? 4 : 3;
        const lod = floatArg(
          id,
          out[k]!,
          node.arguments[k]!,
          id === 'textureSampleBias' ? 'bias' : 'level',
          sourceFile,
          scope,
          diagnostics,
        );
        if (!lod) return undefined;
        out[k] = lod;
      }
      if (id === 'textureSampleGrad') {
        const first = isArray ? 4 : 3;
        for (const k of [first, first + 1]) {
          if (
            !vecArg(id, tex.type, out[k]!, node.arguments[k]!, 'gradient', sourceFile, diagnostics)
          )
            return undefined;
        }
      }
      return { op: 'call', type: texel, fn, args: out };
    }
    case 'textureLoad': {
      if (tex.type.dim === 'cube' || tex.type.dim === 'cube-array') {
        pushDiag(
          diagnostics,
          sourceFile,
          node,
          `textureLoad has no cube form on either target: a ${shown} is looked up by ` +
            `direction, so read it with textureSample or textureSampleLevel.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      const want = isArray ? 4 : 3;
      if (!arity(id, args, want, node, sourceFile, diagnostics)) return undefined;
      if (
        !vecArg(id, tex.type, args[1]!, node.arguments[1]!, 'coordinate', sourceFile, diagnostics)
      )
        return undefined;
      if (tex.type.dim === '1d') {
        const c = intArg(
          id,
          args[1]!,
          node.arguments[1]!,
          i32T,
          'coordinate',
          sourceFile,
          diagnostics,
        );
        if (!c) return undefined;
        args = [args[0]!, c, ...args.slice(2)];
      }
      const out = [...args];
      if (isArray) {
        const layer = intArg(
          id,
          out[2]!,
          node.arguments[2]!,
          i32T,
          'layer',
          sourceFile,
          diagnostics,
        );
        if (!layer) return undefined;
        out[2] = layer;
      }
      const levelIndex = isArray ? 3 : 2;
      const level = intArg(
        id,
        out[levelIndex]!,
        node.arguments[levelIndex]!,
        u32T,
        'mip level',
        sourceFile,
        diagnostics,
      );
      if (!level) return undefined;
      out[levelIndex] = level;
      const unsignedCoord = out[1]!.type.kind === 'vec' && out[1]!.type.elem === 'u32';
      const fn = isArray
        ? unsignedCoord
          ? 'textureLoadArrayU'
          : 'textureLoadArray'
        : unsignedCoord
          ? tex.type.dim === '3d'
            ? 'textureLoad3dU'
            : 'textureLoadU'
          : id;
      return { op: 'call', type: texel, fn, args: out };
    }
    default:
      return undefined;
  }
}
