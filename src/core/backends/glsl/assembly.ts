import type {
  ShaderType,
  ModuleDecl,
  StructDecl,
  BindingDecl,
  FuncDecl,
  Expr,
  Stmt,
} from '../../ir/index.js';
import { stageOf } from '../../ir/index.js';
import { collectFnRefs, emptyRefSet, typeStructNames } from '../../ir/collect-refs.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { EmitChoiceError } from '../../emit-choice-error.js';
import { INTRINSIC_HELPERS } from '../../intrinsics.js';
import { ldexpHelperDefs } from '../../intrinsics/bit-formats.js';
import { BIT_HELPER_OF, bitHelperDefs } from '../glsl-bits.js';
import { intDivHelper, intHelperDefs, intHelperUses, type IntHelperUse } from '../glsl-int.js';
import { fragmentRequires, type FragmentDeclares } from '../../fragment.js';
import { fnWrites } from '../../passes/effects.js';
import { texturePairs } from '../../passes/texture-pairs.js';
import { withDeclaredFns } from '../../emit.js';
import { applyTextPlugins } from '../../emit/plugins.js';
import { wgslLayout } from '../../reflect/layout.js';
import { glslDepthSampler, qualified, glslType } from './spelling.js';
import { localLegalizationState, writtenFirst } from './local-zero.js';
import { topoSortStructs, topoSortFuncs } from './topo-sort.js';
import { entryGlobals, isEntry, stageScope } from './stage-scope.js';
import { structByName } from './entry-builtins.js';
import { glslModuleVar, glslEs300Backend } from './backend.js';
import { overrideLines, overridesAsMacros, readOverridesAsConstants } from './override-macros.js';
import { isMovedLocal, movedLocalReached } from './moved-locals.js';
import { assertHostBlockStructsAreNotShared } from './host-block-structs.js';
import { spellingsOf } from '../../spelling-plan.js';
import { isModuleOwnedStructUniform } from '../../spelling-uniform-blocks.js';
import { emitGlslEntry } from './entry.js';
import type { GlslEmitOptions } from './options.js';
import { nameTable } from '../../name-table.js';

function emitGlslUbo(
  b: BindingDecl,
  struct: StructDecl,
  structs: ReadonlyMap<string, StructDecl>,
  moduleBlock?: string,
): string {
  wgslLayout(struct, 'std140', structs);
  if (moduleBlock !== undefined)
    return `layout(std140) uniform ${moduleBlock} {\n  ${glslType(b.type)} ${b.name};\n};`;
  const fields = struct.fields.map((f) => `  ${glslType(f.type)} ${f.name};`).join('\n');
  return `layout(std140) uniform ${struct.name} {\n${fields}\n} ${b.name};`;
}

export function assertTextureSamplerPairs(
  m: ModuleDecl,
  functions: readonly FuncDecl[],
  writtenNames: ReadonlyMap<string, string>,
): void {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const pairs = texturePairs(
    new Set(functions.map((f) => f.name)),
    byName,
    new Set(byName.keys()),
    new Set(m.bindings.map((b) => b.name)),
    true,
  );
  const written = (name: string): string => writtenNames.get(name) ?? name;
  for (const [texture, samplers] of pairs) {
    if (samplers.size < 2) continue;
    throw new UnsupportedFeatureError(
      `glsl-es300: it samples "${written(texture)}" with ${[...samplers].map((n) => `"${written(n)}"`).join(' and ')}, and a texture with more than one sampler is not supported yet on the WebGL2 tier. Declare the texture twice, one binding per sampler.`,
    );
  }
}

export function assembleGlsl(
  extHeader: string,
  lowered: ModuleDecl,
  writtenBindings: ReadonlyMap<string, string>,
  stage: 'vertex' | 'fragment' | undefined,
  opts?: GlslEmitOptions,
  keepEntry?: string,
  fragment?: { readonly omitEntries: boolean },
): GlslAssembly {
  const { module, constantOf } =
    fragment === undefined ? readOverridesAsConstants(lowered) : overridesAsMacros(lowered);
  return withDeclaredFns(module, () =>
    assembleGlslParts(
      extHeader,
      module,
      constantOf,
      writtenBindings,
      stage,
      opts,
      keepEntry,
      fragment?.omitEntries,
    ),
  );
}

function assembleGlslParts(
  extHeader: string,
  lowered: ModuleDecl,
  constantOf: ReadonlyMap<string, string>,
  writtenBindings: ReadonlyMap<string, string>,
  stage: 'vertex' | 'fragment' | undefined,
  opts?: GlslEmitOptions,
  keepEntry?: string,
  omitEntries?: boolean,
): GlslAssembly {
  const structs = new Map(lowered.structs.map((s) => [s.name, s]));
  localLegalizationState.zeroStructs = structs;
  localLegalizationState.writtenFirst = writtenFirst(lowered.funcs);

  const entries = lowered.funcs.filter(
    (f) =>
      isEntry(f) &&
      (stage === undefined || stageOf(f) === stage) &&
      (keepEntry === undefined || f.name === keepEntry),
  );
  if (stage !== undefined && omitEntries !== true && entries.length > 1) {
    throw new EmitChoiceError(
      `glsl-es300: the ${stage} stage has ${String(entries.length)} entries ` +
        `(${entries.map((f) => f.name).join(', ')}) and a GLSL ES 3.00 shader has one main(); ` +
        `name the one to emit with emitGlslStages's ${stage}Entry option`,
    );
  }
  const scope = stage === undefined ? null : stageScope(lowered, entries);
  const helpers = lowered.funcs.filter(
    (f) => !isEntry(f) && (scope === null || scope.fns.has(f.name)),
  );

  const pairRoots =
    stage === undefined || !lowered.funcs.some(isEntry) ? [...helpers, ...entries] : entries;
  assertTextureSamplerPairs(lowered, pairRoots, writtenBindings);

  const { uniformBlocks: blockPlan, overrides: overridePlan } = spellingsOf(lowered).glsl;
  const moduleBlockOf = (b: BindingDecl): string | undefined => {
    const planned = blockPlan.get(writtenBindings.get(b.name) ?? b.name);
    return planned !== undefined && isModuleOwnedStructUniform(b) && planned.member === b.name
      ? planned.block
      : undefined;
  };
  const bindingStructNames = new Set<string>();
  for (const b of lowered.bindings)
    if (b.type.kind === 'struct' && moduleBlockOf(b) === undefined)
      bindingStructNames.add(b.type.name);
  assertHostBlockStructsAreNotShared(
    structs,
    lowered.bindings.filter(
      (b) => b.owner === 'host' || scope === null || scope.bindings.has(b.name),
    ),
    moduleBlockOf,
  );

  const samplerPrecisions = [
    ...new Set(
      lowered.bindings
        .filter((b) => scope === null || scope.bindings.has(b.name))
        .flatMap((b) =>
          b.type.kind === 'texture' && b.type.dim !== '2d-ms'
            ? [glslType(b.type)]
            : b.type.kind === 'depth-texture'
              ? [glslDepthSampler(b.type)]
              : [],
        ),
    ),
  ]
    .filter((s) => s !== 'sampler2D' && s !== 'samplerCube')
    .sort();
  const preamble: string[] = [
    '#version 300 es',
    ...(extHeader ? [extHeader] : []),
    `precision ${opts?.floatPrecision ?? 'highp'} float;`,
    'precision highp int;',
    ...samplerPrecisions.map((s) => `precision highp ${s};`),
  ];
  const parts: string[] = [];

  const pins = nameTable(opts?.overrideValues);

  // Why: the GLSL preprocessor's `#if` evaluates integer constant expressions only, so an override is a `#define` whose value a runtime `if` reads and the compiler folds.
  const writtenOverrides = new Map([...overridePlan].map(([name, spelled]) => [spelled, name]));
  if (lowered.overrides?.length)
    parts.push(
      lowered.overrides
        .map((o) => {
          const pinned = pins[writtenOverrides.get(o.name) ?? o.name];
          const define =
            pinned !== undefined
              ? `#define ${o.name} ${glslEs300Backend.literal(pinned, o.type)}`
              : `#ifndef ${o.name}\n#define ${o.name} ${glslEs300Backend.literal(o.default, o.type)}\n#endif`;
          return overrideLines(o, define, constantOf);
        })
        .join('\n'),
    );

  const structSlot = parts.length;
  parts.push('');

  if (lowered.consts.length)
    parts.push(lowered.consts.map((c) => glslEs300Backend.emitConst(c)).join('\n'));
  const emitted = omitEntries === true ? helpers : [...helpers, ...entries];
  const vars = (lowered.vars ?? []).filter(
    (v) => !isMovedLocal(v) || movedLocalReached(v, emitted),
  );
  if (vars.length) parts.push(vars.map((v) => glslModuleVar(v, structs)).join('\n'));

  const structCandidates = lowered.structs.filter(
    (s) => !bindingStructNames.has(s.name) && (scope === null || scope.structs.has(s.name)),
  );

  const bindingLines: string[] = [];
  for (const b of lowered.bindings) {
    if (scope !== null && !scope.bindings.has(b.name)) continue;
    if (b.type.kind === 'texture')
      bindingLines.push(`uniform ${qualified(b)}${glslType(b.type)} ${b.name};`);
    // A depth texture is the shadow sampler its comparison sampler fuses into (item 11).
    else if (b.type.kind === 'depth-texture')
      bindingLines.push(`uniform ${qualified(b)}${glslDepthSampler(b.type)} ${b.name};`);
    // A standalone WGSL sampler binding is FUSED into the texture's combined
    // sampler2D (textureSample(tex,samp,uv) → texture(tex,uv)), so it emits no
    // separate GLSL uniform. The host reflection maps the texture binding to a
    // texture unit and drops the sampler binding to match. A comparison sampler
    // fuses the same way, into the shadow form.
    else if (b.type.kind === 'sampler' || b.type.kind === 'sampler-comparison') {
      /* fused into the texture's sampler2D / sampler2DShadow — skip */
    } else if (b.space === 'storage')
      throw new UnsupportedFeatureError(
        'glsl-es300: storage buffer (SSBO) — not supported yet by the GLSL backend (Rule 10.5); fail-closed',
      );
    else if (b.type.kind === 'struct')
      bindingLines.push(
        emitGlslUbo(b, structByName(structs, b.type.name), structs, moduleBlockOf(b)),
      );
    // A LOOSE default-block uniform (set via glUniform*), rather than a std140 block.
    // Two ways in, and they are the same lowering reached for different reasons:
    //
    //   • `owner: 'host'` (X-GIS #1710) — a HOST-OWNED uniform, which is what a GLSL host
    //     prelude actually provides. Declared per-value by `hostUniform`, so the choice
    //     is a property of the DECLARATION rather than of the whole emit. Before this,
    //     the only way to reach this spelling was to emit the block and cut it back open
    //     with string surgery — bypassing reflect(), and breaking outright under
    //     `minify()`, which collapses the whitespace such a parse depends on.
    //   • `emulateCompute` — the compute-GPGPU path's bare `u_count: uvec4`, unchanged.
    //
    // `precision` is emitted only when the declaration asked for one: a fragment composed
    // into a host program does not get our precision preamble, so the qualifier has to be
    // able to ride on the declaration itself (X-GIS #1711).
    else if (
      b.space === 'uniform' &&
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- see lowerForGlsl: the deprecated flag's own implementation.
      (b.owner === 'host' || opts?.emulateCompute) &&
      (b.type.kind === 'scalar' || b.type.kind === 'vec' || b.type.kind === 'mat')
    )
      bindingLines.push(`uniform ${qualified(b)}${glslType(b.type)} ${b.name};`);
    else
      throw new UnsupportedFeatureError(
        `glsl-es300: uniform binding '${b.name}' must be a struct (a std140 UBO block)`,
      );
  }
  if (bindingLines.length) parts.push(bindingLines.join('\n\n'));

  const helperRefs = emptyRefSet();
  for (const f of [...helpers, ...entries]) collectFnRefs(f, helperRefs);
  const declared = new Set(lowered.funcs.map((f) => f.name));
  const helperDefs = Object.entries(INTRINSIC_HELPERS)
    .filter(([id]) => id !== 'ldexp' && helperRefs.calls.has(id) && !declared.has(id))
    .map(([, h]) => h.def);
  const bitCalls: { fn: string; argType: ShaderType }[] = [];
  const ldexpTypes: ShaderType[] = [];
  const seeBitCall = (e: Expr): void => {
    if (e.op !== 'call' || declared.has(e.fn) || e.args[0] === undefined) return;
    if (e.fn === 'ldexp') ldexpTypes.push(e.args[0].type);
    else if (e.fn in BIT_HELPER_OF) bitCalls.push({ fn: e.fn, argType: e.args[0].type });
  };
  for (const f of [...helpers, ...entries]) {
    for (const st of f.body) eachStmtExpr(st, (e) => eachExpr(e, seeBitCall));
  }
  const formatDefs = [...helperDefs, ...ldexpHelperDefs(ldexpTypes)];
  if (formatDefs.length) parts.push(formatDefs.join('\n\n'));
  const bitDefs = bitHelperDefs(bitCalls);
  if (bitDefs.length) parts.push(bitDefs.join('\n\n'));
  const intUses: IntHelperUse[] = [];
  const seeIntUse = (e: Expr): void => intHelperUses(e, intUses);
  const seeIntStmt = (st: Stmt): void => {
    if (st.s === 'assignOp') {
      const helper = intDivHelper(st.bop, st.expr, st.target.type);
      if (helper !== undefined) intUses.push({ helper, type: st.target.type });
    }
    eachStmtExpr(st, (e) => eachExpr(e, seeIntUse), seeIntStmt);
  };
  for (const f of [...helpers, ...entries]) for (const st of f.body) seeIntStmt(st);
  const intDefs = intHelperDefs(intUses);
  if (intDefs.length) parts.push(intDefs.join('\n\n'));

  const topo = topoSortFuncs(helpers);
  const ordered = topo?.ordered ?? helpers;
  const protos = helpers.filter((f) => topo === null || topo.needsProto.has(f.name));
  if (protos.length) {
    parts.push(
      protos
        .map(
          (f) =>
            `${glslType(f.ret)} ${f.name}(${f.params.map((p) => glslEs300Backend.paramDecl!(p)).join(', ')});`,
        )
        .join('\n'),
    );
  }
  if (ordered.length)
    parts.push(ordered.map((f) => glslEs300Backend.emitFunc(f, opts?.parens)).join('\n\n'));
  if (entries.length && omitEntries !== true) {
    const globals = entryGlobals(lowered, scope);
    const writes = fnWrites(lowered);
    parts.push(
      entries.map((f) => emitGlslEntry(f, structs, writes, opts?.parens, globals)).join('\n\n'),
    );
  }

  const spelled = parts.join('\n');
  const wanted = new Set<string>(
    omitEntries === true
      ? structCandidates.map((s) => s.name)
      : structCandidates
          .filter((s) => new RegExp(`\\b${s.name}\\b`).test(spelled))
          .map((s) => s.name),
  );
  const byName = new Map(structCandidates.map((s) => [s.name, s]));
  const work = [...wanted];
  while (work.length > 0) {
    const st = byName.get(work.pop()!);
    if (!st) continue;
    const nested = new Set<string>();
    for (const fld of st.fields) typeStructNames(fld.type, nested);
    for (const n of nested)
      if (!wanted.has(n)) {
        wanted.add(n);
        work.push(n);
      }
  }
  const plainStructs = topoSortStructs(structCandidates.filter((s) => wanted.has(s.name)));
  parts[structSlot] = plainStructs.map((s) => glslEs300Backend.emitStruct(s)).join('\n\n');

  return {
    preamble,
    sections: parts.filter((p) => p !== ''),
    declares: {
      functions: helpers.map((f) => f.name),
      structs: [...structs.keys()].filter((n) => !bindingStructNames.has(n)),
      bindings: lowered.bindings
        .filter((b) => scope === null || scope.bindings.has(b.name))
        .map((b) => b.name),
      consts: lowered.consts.map((c) => c.name),
      overrides: (lowered.overrides ?? []).map((o) => o.name),
      entryPoints: entries.map((f) => f.name),
    },
    requires: fragmentRequires(lowered, helpers.concat(entries)),
  };
}

interface GlslAssembly {
  readonly preamble: readonly string[];
  readonly sections: readonly string[];
  readonly declares: FragmentDeclares;
  readonly requires: readonly string[];
}

export const joinGlsl = (a: GlslAssembly, opts?: GlslEmitOptions): string =>
  applyTextPlugins([...a.preamble, '', ...a.sections].join('\n') + '\n', opts);
