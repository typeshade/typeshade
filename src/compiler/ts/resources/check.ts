import ts from 'typescript';
import type { ModuleDecl, BindingDecl } from '../../../core/ir/index.js';
import type { ResourceDeclaration } from '../../../core/sampler-declaration.js';
import { SAMPLER_DEFAULTS } from '../../../core/reflect/sampler-state.js';
import { samplerPairsOf } from '../../../core/reflect/sampler-pairs.js';
import { sampledTextures } from '../../../core/passes/texture-pairs.js';
import { sampleTypeOf } from '../../../core/reflect/module.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { TEXTURE_FORMATS, type FormatBinding } from './format-table.js';
import { checkSamplerState, SAMPLER_KEYS } from './sampler-check.js';

type Report = (node: ts.Node | undefined, code: TsCode, message: string) => void;

const declarationNode = (sourceFile: ts.SourceFile, name: string): ts.Node | undefined => {
  for (const stmt of sourceFile.statements)
    if (ts.isVariableStatement(stmt))
      for (const d of stmt.declarationList.declarations)
        if (ts.isIdentifier(d.name) && d.name.text === name) return d;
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
  filterable32: boolean,
  nonFiltering: boolean,
  opaque: boolean,
  at: (code: TsCode, message: string) => void,
): void {
  const row = d.format === undefined ? undefined : TEXTURE_FORMATS[d.format];
  if (d.format === undefined) return;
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
  const wanted = wantedOf(b, paired);
  const fits =
    row.binds.includes(wanted) || (wanted === 'float' && row.binds.includes('unfilterable-float'));
  if (!fits)
    return at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' does not fit the texture '${b.name}', which a bind group layout takes as sampleType '${wanted}'. Declare a format that holds ${wanted === 'depth' ? 'depth' : wanted === 'uint' ? 'unsigned integers' : wanted === 'sint' ? 'signed integers' : 'floating-point or normalized texels'}.`,
    );
  const refused = !row.binds.includes('float') && !(row.float32 && filterable32);
  if (wanted === 'float' && refused && !nonFiltering && !opaque)
    at(
      TS_CODES.TYPE_MISMATCH,
      `The format '${d.format}' of the texture '${b.name}' cannot be filtered, and a sampler reads the texture as sampleType 'float'. Declare a filterable format, or write the module with "enable float32Filterable" and request the feature 'float32-filterable', or sample it through a sampler declared with every filter 'nearest'.`,
    );
}

export function applyResources(
  sourceFile: ts.SourceFile,
  module: ModuleDecl,
  resources: Readonly<Record<string, ResourceDeclaration>>,
): { readonly module: ModuleDecl; readonly diagnostics: readonly TsCompilerDiagnostic[] } {
  const diagnostics: TsCompilerDiagnostic[] = [];
  const report: Report = (node, code, message) =>
    diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  const byName = new Map(module.bindings.map((b) => [b.name, b]));
  const sampled = sampledTextures(module);
  const pairs = samplerPairsOf(module, () => undefined).pairs;
  const filterable32 = (module.enables ?? []).includes('float32Filterable');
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
    const keys = Object.keys(d);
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
      const mine = pairs.filter((p) => p.texture === name).map((p) => p.sampler);
      const nonFiltering =
        sampled !== undefined &&
        mine.length > 0 &&
        mine.every((s) => {
          const sd = resources[s];
          return (
            sd !== undefined &&
            (['magFilter', 'minFilter', 'mipmapFilter'] as const).every(
              (k) => (sd[k] ?? SAMPLER_DEFAULTS[k]) === 'nearest',
            )
          );
        });
      const before = diagnostics.length;
      checkTexture(b, d, paired, filterable32, nonFiltering, sampled === undefined, at);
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
