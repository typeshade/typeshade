import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { f32T, u32T, vec2uT } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import { authorTypeText } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { vecArg, intArg, arity } from './args.js';

/** The reads of a multisampled texture, colour or depth (roadmap 0.4 item 13): `textureLoad(t,
 *  coords, sampleIndex)` yields one sample (`vec4<T>`, or `f32` on the depth twin),
 *  `textureNumSamples(t)` the count and `textureDimensions(t)` the size. Nothing else applies —
 *  WGSL §6.6.3: a multisampled texture cannot be used with a sampler — so every sampling,
 *  comparison and gather form is refused with the read that does apply. WGSL-only under the
 *  `msaaTextureLoad` capability the binding derives; its GLSL lowering is not supported yet (Rule 10.5). */
export function lowerMultisampledCall(
  id: string,
  tex: Extract<ShaderType, { kind: 'texture' | 'depth-texture' }>,
  args: readonly Expr[],
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const shown = authorTypeText(tex);
  const depth = tex.kind === 'depth-texture';
  switch (id) {
    case 'textureDimensions':
      return arity(id, args, 1, node, sourceFile, diagnostics)
        ? { op: 'call', type: vec2uT, fn: 'textureDimensionsMs', args: [...args] }
        : undefined;
    case 'textureNumSamples':
      return arity(id, args, 1, node, sourceFile, diagnostics)
        ? { op: 'call', type: u32T, fn: id, args: [...args] }
        : undefined;
    case 'textureLoad': {
      if (!arity(id, args, 3, node, sourceFile, diagnostics)) return undefined;
      if (!vecArg(id, tex, args[1]!, node.arguments[1]!, 'coordinate', sourceFile, diagnostics))
        return undefined;
      // The third argument is a SAMPLE INDEX, an integer like a level, retyped the same way.
      const sample = intArg(
        id,
        args[2]!,
        node.arguments[2]!,
        u32T,
        'sample index',
        sourceFile,
        diagnostics,
      );
      if (!sample) return undefined;
      const type: ShaderType = depth ? f32T : { kind: 'vec', n: 4, elem: tex.elem };
      return {
        op: 'call',
        type,
        fn: depth ? 'textureLoadDepthMs' : 'textureLoadMs',
        args: [args[0]!, args[1]!, sample],
      };
    }
    case 'textureNumLayers':
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `textureNumLayers needs an array texture; a ${shown} has samples, not layers, and ` +
          `textureNumSamples(t) is their count.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    default:
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `${id} cannot read a ${shown}: a multisampled texture cannot be used with a sampler. ` +
          `Read one sample with textureLoad(t, coords, sampleIndex); textureNumSamples(t) is ` +
          `how many there are.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
  }
}
