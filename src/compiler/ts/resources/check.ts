import type { Node, SourceFile } from 'typescript/ast';
import { isIdentifier, isVariableStatement } from 'typescript/ast/is';
import type { ModuleDecl, BindingDecl } from '../../../core/ir/index.js';
import type { ResourceDeclaration } from '../../../core/sampler-declaration.js';
import { sampledTextures } from '../../../core/passes/texture-pairs.js';
import { sampleTypeOf } from '../../../core/reflect/module.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { TEXTURE_FORMATS, type FormatBinding } from './format-table.js';
import { checkSamplerState, SAMPLER_KEYS } from './sampler-check.js';

type Report = (node: Node | undefined, code: TsCode, message: string) => void;

const declarationNode = (sourceFile: SourceFile, name: string): Node | undefined => {
  for (const stmt of sourceFile.statements)
    if (isVariableStatement(stmt))
      for (const d of stmt.declarationList.declarations)
        if (isIdentifier(d.name) && d.name.text === name) return d;
  return undefined;
};

const wantedOf = (b: BindingDecl, paired: boolean): FormatBinding =>
  b.type.kind === 'depth-texture'
    ? 'depth'
    : b.type.kind === 'texture'
      ? sampleTypeOf(b.type, paired)
      : 'float';

function checkTexture(
  b: BindingDecl,
  d: ResourceDeclaration,
  paired: boolean,
  at: (code: TsCode, message: string) => void,
): void {
  if (d.format === undefined) return;
  const row = TEXTURE_FORMATS.get(d.format);
  if (row === undefined)
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' is no GPUTextureFormat. Spell the format as WebGPU does, for example 'rgba8unorm'.`,
    );
  if (row.feature !== undefined)
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' needs the optional device feature '${row.feature}'. A declaration cannot request a feature yet: use a format that needs none.`,
    );
  const dim = b.type.kind === 'texture' || b.type.kind === 'depth-texture' ? b.type.dim : '2d';
  if (row.depthStencil !== undefined && (dim === '1d' || dim === '3d'))
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' is a depth or stencil format, and a '${dim}' texture cannot take one. Declare a color format.`,
    );
  if (dim === '2d-ms' && row.multisample === undefined)
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' cannot be multisampled in WebGPU. Declare a format that can, for example 'rgba8unorm'.`,
    );
  const wanted = wantedOf(b, paired);
  if (row.binds.includes(wanted)) return;
  if (wanted === 'float' && row.binds.includes('unfilterable-float'))
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' cannot be filtered, and a bind group layout takes the texture as sampleType 'float'. Declare a filterable format. A texture that no sampler reads takes an unfilterable one.`,
    );
  if (wanted !== 'depth' && row.binds.length === 1 && row.binds[0] === 'depth')
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' is a depth format. Declare the binding as a texture_depth type, or declare a color format.`,
    );
  at(
    TS_CODES.TYPE_MISMATCH,
    `The format '${d.format}' does not fit the texture '${b.name}', which a bind group layout takes as sampleType '${wanted}'. Declare a format that holds ${wanted === 'depth' ? 'depth' : wanted === 'uint' ? 'unsigned integers' : wanted === 'sint' ? 'signed integers' : 'floating-point or normalized texels'}.`,
  );
}

export function applyResources(
  sourceFile: SourceFile,
  module: ModuleDecl,
  resources: Readonly<Record<string, ResourceDeclaration>>,
): { readonly module: ModuleDecl; readonly diagnostics: readonly TsCompilerDiagnostic[] } {
  const diagnostics: TsCompilerDiagnostic[] = [];
  if (typeof resources !== 'object' || resources === null)
    return {
      module,
      diagnostics: [
        makeDiagnostic(
          sourceFile,
          undefined,
          `resources is ${JSON.stringify(resources) ?? String(resources)}. It is an object that maps a binding name to its declaration.`,
          TS_CODES.TYPE_MISMATCH,
        ),
      ],
    };
  const report: Report = (node, code, message) =>
    diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  const byName = new Map(module.bindings.map((b) => [b.name, b]));
  const sampled = sampledTextures(module);
  const declared = new Map<string, ResourceDeclaration>();
  for (const [name, d] of Object.entries(resources)) {
    const b = byName.get(name);
    if (b === undefined) {
      const names = module.bindings
        .filter((x) =>
          ['texture', 'depth-texture', 'sampler', 'sampler-comparison'].includes(x.type.kind),
        )
        .map((x) => `'${x.name}'`);
      report(
        undefined,
        TS_CODES.UNKNOWN_NAME,
        `resources names '${name}', which is no binding of this module. The textures and samplers are: ${names.length > 0 ? names.join(', ') : 'none'}.`,
      );
      continue;
    }
    const node = declarationNode(sourceFile, name);
    const at = (code: TsCode, message: string): void => report(node, code, message);
    const isTexture = b.type.kind === 'texture' || b.type.kind === 'depth-texture';
    const isSampler = b.type.kind === 'sampler' || b.type.kind === 'sampler-comparison';
    if (!isTexture && !isSampler) {
      at(
        TS_CODES.TYPE_MISMATCH,
        b.type.kind === 'storage-texture'
          ? `resources declares '${name}', a storage texture. Its format is part of its type, so a declaration adds nothing: remove the entry.`
          : `resources declares '${name}', which is a buffer. Only a sampled texture takes a format and only a sampler takes sampler state: remove the entry.`,
      );
      continue;
    }
    if (typeof d !== 'object' || d === null || Array.isArray(d)) {
      at(
        TS_CODES.TYPE_MISMATCH,
        `resources declares '${name}' as ${JSON.stringify(d) ?? String(d)}. A declaration is an object, for example { ${isTexture ? "format: 'rgba8unorm'" : "magFilter: 'linear'"} }.`,
      );
      continue;
    }
    const keys = Object.keys(d).filter((k) => (d as Record<string, unknown>)[k] !== undefined);
    const known = isTexture ? ['format'] : [...SAMPLER_KEYS];
    const strange = keys.filter((k) => !known.includes(k));
    if (strange.length > 0) {
      at(
        TS_CODES.TYPE_MISMATCH,
        `resources declares ${strange.map((k) => `'${k}'`).join(', ')} on the ${isTexture ? 'texture' : 'sampler'} '${name}', which takes only ${known.map((k) => `'${k}'`).join(', ')}.`,
      );
      continue;
    }
    if (isSampler) {
      const before = diagnostics.length;
      checkSamplerState(b, d, at);
      if (diagnostics.length > before) continue;
    } else {
      const paired = sampled === undefined || sampled.has(name);
      const before = diagnostics.length;
      checkTexture(b, d, paired, at);
      if (diagnostics.length > before) continue;
    }
    declared.set(name, d);
  }
  return {
    module:
      declared.size === 0
        ? module
        : {
            ...module,
            bindings: module.bindings.map((b) =>
              declared.has(b.name) ? { ...b, declaration: declared.get(b.name)! } : b,
            ),
          },
    diagnostics,
  };
}
