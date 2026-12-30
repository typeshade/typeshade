// Why: the IR does not keep the source's export list. A generic function exists only as its
// instances and a function that takes a function only per use, a class method is `P_len` and an
// enum is the constants `Mode_A` and `Mode_B`. So the face is read off the source's `export`s and
// the lowering's symbol table, and the IR is consulted for what each callable function reaches.
// Rule 6.1, Rule 8.22, Rule 8.23, Rule 8.24, Rule 11.8 and Rule 11.10 (docs/language-design.md) name this file;
// the reqs/ items of these rules read these keywords in it.

import { shownParamName } from './lower/function-signature/pattern-parameter.js';
import { externPartOf } from './host-functions/registry.js';
import { hostSymbolsUsed } from '../../core/ir/host-functions.js';
import type { Identifier, VariableDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleDeclaration,
  isTypeAliasDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emitModule } from '../../core/backends/wgsl.js';
import { generateModuleJs } from '../../core/cpu-codegen.js';
import { zeroOf } from '../../core/cpu-runtime.js';
import type { HostType } from '../../core/host-values.js';
import type { ConstDecl, ModuleDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { keyedStructsOf } from './host-face/private-keys.js';
import { grownChecked, madeFace } from './host-face/made.js';
import { recordedEntries } from './host-face/recorded-entries.js';
import { exportsOf, type ExportRef } from './host-face/exports.js';
import { wgslLoweredOf } from './source-file/wgsl-lowered.js';
import { buildManifest } from '../../core/manifest.js';
import { withModuleFile } from './with-module-file.js';
import {
  calleesOf,
  closureOf,
  emittedReachOf,
  reachOf,
  type BindingReach,
} from '../../core/manifest/reach.js';
import { fnEffectsOf, fnReads, fnWrites } from '../../core/passes/effects.js';
import { hostContentReads } from './host-content-access.js';
import { exportDocs, type ExportDocs } from './host-docs.js';
import { hostNotes } from './host-face/host-notes.js';
import { topLevelDeclarations } from './host-exports.js';
import { type FaceExport } from './host-face-contracts.js';
import { listedConstant, REASON, unlistedReason } from './host-face-shared.js';
import { moduleText } from './host-module.js';
import { moduleExtras } from './host-module-extras.js';
import { hostTypeOf } from './host-types.js';
import { viewText, type Naming, type ViewTypes } from './host-view.js';
import { structNames } from './host-view/struct-names.js';
import { classFace } from './host-face/class-face.js';
import { authoredParamName } from './lower/authored-param-name.js';
import { constantNameOf } from './joined-names/constants.js';
import { compiledForFace } from './host-face/compiled-for-face.js';
import { emittedStructDecls } from './structs.js';
import type { FaceCtx } from './host-face/context.js';
import { gpuOnlyCall } from './host-face/reach.js';
import { guardOf } from './host-face/guard.js';
import { isFunctionType } from './host-face/type-nodes.js';
import { generatedClass } from './host-face/class-calls.js';
import { cpuFormOf, keptFunctions } from './host-face/keep.js';
import { holdsCpuTier, withoutCpuOnlyKernels } from './host-face/tiers.js';
import { structNamedBy } from './host-face/named-struct.js';
import { never } from './host-face/never-export.js';
import type { BindingRef } from './host-face/binding-ref.js';
import { resourceFaces } from './host-face/resource-faces.js';
import type { HostFaceOptions, HostFace } from './host-face/contracts.js';
import { typeOfBinding, namedBindings } from './host-face/entry-bindings.js';
import { computeFace, fragmentFace } from './host-face/stage-faces.js';
import { withDefaults, withFill } from './host-face/param-fill.js';
import { reported } from './host-face/reported.js';
import { writtenNamesOf } from './host-face/written-names.js';
import { kernelFace } from './host-face/kernel-face.js';
export { fuseRecord } from './host-face/kernel-fuse.js';
export { typeOfBinding } from './host-face/entry-bindings.js';
export type { HostFaceOptions, HostFace } from './host-face/contracts.js';
export {
  hostViewPath,
  isShaderModulePath,
  formatBuildErrors,
  formatBuildNotes,
} from './host-face/build-paths.js';
export { bareArrays } from './host-face/kernel-facts.js';
export { type HostExport } from './host-face-contracts.js';
export { hostTypeOf } from './host-types.js';

/**
 * Compute the host face of one shader module: which exports a host can call (Rule 8.20), their
 * host types (Rule 8.21), the host view `tsc` reads, and the generated module a bundler reads,
 * which runs the CPU tier's code at `f32` precision (Rule 11.7).
 *
 * A module that does not compile has no face: the result carries the diagnostics alone. A module
 * that uses a symbol the host supplies carries a `message` diagnostic for each, at its line.
 *
 * The Vite plugin and `typeshade sync` call it, and `typeshade/language-service` exports it for a
 * tool that runs host code without Vite (change 0062): `readDocument` reads each file the module
 * imports from where the tool keeps it.
 */
export function hostFace(source: string, options: HostFaceOptions): HostFace {
  const compiled = compiledForFace(source, options);
  if ('refused' in compiled) return compiled.refused;
  const { result: r, linked, hostName, sourceFile } = compiled;
  const files = linked?.linked.readFiles ?? [hostName];
  if (r.diagnostics.some((d) => d.category === 'error')) {
    return { diagnostics: r.diagnostics, files };
  }
  const cpuTier = holdsCpuTier(options.tiers);
  const faceSource = linked?.sourceFile ?? sourceFile;
  const faceSymbols = linked?.symbols ?? r.symbols;

  const structDecls = emittedStructDecls(r.structs);
  const m: ModuleDecl = {
    consts: [...r.consts],
    structs: structDecls,
    bindings: [...r.bindings],
    funcs: [...r.funcs],
    overrides: [...r.overrides],
    vars: [...r.vars],
    enables: [...r.enables],
    ...externPartOf(r),
  };
  const cpuStructs = new Map(structDecls.map((s) => [s.name, s]));
  const structs = keyedStructsOf(cpuStructs, r.structs);
  const declared = new Set(m.funcs.map((f) => f.name));
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const callees = new Map(m.funcs.map((f) => [f.name, calleesOf(f, declared)]));
  const reads = fnReads(m);
  const writes = fnWrites(m);
  const bindingNames = new Set(m.bindings.map((b) => b.name));
  const workgroupNames = new Set(
    (m.vars ?? []).filter((v) => v.space === 'workgroup').map((v) => v.name),
  );
  const overrideNames = new Set((m.overrides ?? []).map((o) => o.name));
  const privateNames = new Set((m.vars ?? []).map((v) => v.name));
  const constsByName = new Map<string, ConstDecl>(m.consts.map((c) => [c.name, c]));

  const reachProblem = (fn: string): string | undefined => {
    const hosts = hostSymbolsUsed(m, fn);
    if (hosts.length > 0) return REASON.reachesHost(hosts.join(', '));
    for (const g of closureOf(fn, callees)) {
      const f = byName.get(g)!;
      const touched = new Set([...(reads.get(g) ?? []), ...fnEffectsOf(g, writes).outside]);
      for (const n of touched) {
        if (bindingNames.has(n)) return REASON.binding;
        if (workgroupNames.has(n)) return REASON.workgroup;
      }
      const gpu = gpuOnlyCall(f, declared);
      if (gpu !== undefined) return REASON.gpuOnly(gpu);
    }
    return undefined;
  };

  const lowered = r.wgsl !== undefined ? wgslLoweredOf(r) : undefined;
  let emittedReach: ((entry: string) => BindingReach) | undefined;
  const faces: (FaceExport | BindingRef)[] = [];
  const docs = new Map<string, ExportDocs>();
  const declaredAt = topLevelDeclarations(faceSource);
  const hostNames = new Set<string>();
  for (const ref of exportsOf(faceSource)) {
    const written =
      ref.decl === undefined
        ? undefined
        : exportDocs(ref.decl, faceSource, declaredAt, linked?.linked);
    if (written !== undefined) docs.set(ref.name, written);
    faces.push(
      faceOf(ref, {
        sf: faceSource,
        symbols: faceSymbols,
        byName,
        structs,
        cpuStructs,
        collected: r.structs,
        constsByName,
        bindingNames,
        overrideNames,
        privateNames,
        reachProblem,
        ...(options.fuse !== false ? { fuse: { origin: options.origin ?? options.fileName } } : {}),
        hostNames,
        entry: {
          module: m,
          bindings: m.bindings,
          reads,
          writes,
          reach: (entry) =>
            (emittedReach ??= lowered !== undefined ? reachOf(lowered) : emittedReachOf(m))(entry),
          callees,
          declared,
          workgroupZero: Object.fromEntries(
            (m.vars ?? [])
              .filter((v) => v.space === 'workgroup')
              .map((v) => [v.name, zeroOf(v.type, structs)]),
          ),
          ...guardOf(r.wgsl),
        },
      }),
    );
  }

  const exports = resourceFaces(faces, m.bindings);

  const keep = keptFunctions(exports, callees, declared, cpuTier);
  const ranges = exports.flatMap((e) => (e.kind === 'kernel' ? e.ranges : []));
  const gen = generateModuleJs(
    { ...m, funcs: withDefaults([...m.funcs, ...ranges], keep, exports).map(grownChecked) },
    { precision: 'f32' },
  );
  const fallbacks = new Set(gen.fallbacks);
  const generated = (fn: string): boolean =>
    ![...closureOf(fn, callees)].some((g) => fallbacks.has(g));
  const final = exports.map((e): FaceExport => {
    if (e.kind === 'function') {
      if (!generated(e.fn)) return { kind: 'never', name: e.name, reason: REASON.fallback };
      return e;
    }
    if (e.kind === 'class') return generatedClass(e, generated);
    if (e.kind !== 'compute' && e.kind !== 'fragment') return e;
    if (e.entry.noCpu !== undefined) return e;
    for (const g of closureOf(e.entry.fn, callees))
      if (fallbacks.has(g))
        return { ...e, entry: { ...e.entry, noCpu: REASON.fallback } } as FaceExport;
    return e;
  });

  const {
    wgsl,
    emitted,
    log,
    logged: recordedExports,
  } = recordedEntries(m, final, options, r.wgsl ?? '');
  let logged = recordedExports;
  const wgslInteger =
    guardOf(wgsl).guard !== undefined ? emitModule(emitted, { fp64Flavor: 'integer' }) : undefined;

  const stem = options.fileName.replace(/\\/g, '/').split('/').pop()!;
  const built = buildManifest(
    m,
    {
      console: options.console === 'never' ? 'never' : options.console === 'gpu',
      ...(options.ir === true ? { ir: true } : {}),
    },
    r.wgsl,
    lowered,
  );
  const pack = withModuleFile(built, m);
  logged = logged.map((e) =>
    e.kind === 'compute' && pack.overrides.length !== 0
      ? { ...e, entry: { ...e.entry, overrides: pack.overrides } }
      : e,
  );
  const naming: Naming = { named: structNames(logged, false), structs };
  const bindingType = (n: string): ShaderType | undefined => typeOfBinding(m.bindings, n);
  logged = logged.map((e) =>
    e.kind === 'compute' || e.kind === 'fragment' ? namedBindings(e, bindingType, naming) : e,
  );
  const written = writtenNamesOf(linked);
  logged = logged.map(written.inSentences);
  const typed = logged.map(written.inTypes);
  const typesOf: ViewTypes = {
    naming,
    binding: bindingType,
    param: (fn, name) => byName.get(fn)?.params.find((p) => p.name === name)?.type,
  };
  const face = {
    diagnostics: [
      ...r.diagnostics,
      ...hostNotes(faceSource, linked?.linked, pack.requires, hostName),
    ],
    exports: typed.map(reported),
    view: viewText(
      stem,
      logged,
      options.runtime ?? 'typeshade/runtime/internal',
      pack,
      docs,
      typesOf,
    ),
    files,
  };
  return {
    ...face,
    ...moduleText(
      stem,
      cpuTier ? typed : withoutCpuOnlyKernels(typed),
      gen,
      options.runtime ?? 'typeshade/runtime/internal',
      wgsl,
      wgslInteger,
      pack,
      hostContentReads(m),
      moduleExtras(options, log, cpuFormOf(options, exports, callees, declared, keep)),
    ),
  };
}

function faceOf(ref: ExportRef, c: FaceCtx): FaceExport | BindingRef {
  const { name, decl } = ref;
  if (decl === undefined) return never(name, ref.missing ?? REASON.unknown);

  const init = isVariableDeclaration(decl) ? decl.initializer : undefined;
  const fnNode = isFunctionDeclaration(decl)
    ? decl
    : init !== undefined && (isArrowFunction(init) || isFunctionExpression(init))
      ? init
      : undefined;
  if (fnNode !== undefined) {
    const nameNode = isFunctionDeclaration(decl) ? decl.name! : (decl as VariableDeclaration).name;
    if (fnNode.typeParameters !== undefined && fnNode.typeParameters.length > 0)
      return never(name, REASON.generic);
    if (fnNode.parameters.some((p) => isFunctionType(p.type, c.sf)))
      return never(name, REASON.takesFunction);
    const at = nameNode.getStart(c.sf);
    const lowered = new Set(
      c.symbols.filter((s) => s.kind === 'function' && s.start === at).map((s) => s.name),
    );
    const fnName = lowered.size === 1 ? [...lowered][0]! : undefined;
    const f = fnName === undefined ? undefined : c.byName.get(fnName);
    if (f === undefined) return never(name, REASON.notLowered);
    if (f.stage === 'vertex') return never(name, REASON.vertex);
    if (f.stage === 'fragment') return fragmentFace(name, f, c);
    if (f.stage === 'compute') return computeFace(name, f, c);
    const hosts = hostSymbolsUsed(c.entry.module, f.name);
    if (hosts.length > 0) return never(name, REASON.reachesHost(hosts.join(', ')));
    if (f.kernel === true) {
      const face = madeFace(kernelFace(name, f, c), f, c);
      if (face.kind === 'kernel') for (const r of face.ranges) c.hostNames.add(r.name);
      return withFill(face, f);
    }
    const params: { name: string; type: HostType }[] = [];
    for (const p of f.params) {
      const t = hostTypeOf(p.type, c.structs);
      if ('none' in t) return never(name, `parameter "${shownParamName(p)}": ${t.none}`);
      if (t.k === 'void') return never(name, `parameter "${shownParamName(p)}" is void`);
      params.push({ name: authoredParamName(p), type: t });
    }
    const result = hostTypeOf(f.ret, c.structs);
    if ('none' in result) return never(name, `its result: ${result.none}`);
    const problem = c.reachProblem(f.name);
    if (problem !== undefined) return never(name, problem);
    const written = f.params.find((p) => p.mode === 'inout');
    if (written !== undefined) return never(name, REASON.reference(authoredParamName(written)));
    return withFill({ kind: 'function', name, fn: f.name, params, result }, f);
  }

  if (isVariableDeclaration(decl)) {
    const local = (decl.name as Identifier).text;
    if (c.bindingNames.has(local)) return { kind: 'binding', name, binding: local };
    if (c.overrideNames.has(local)) return never(name, REASON.override);
    if (c.privateNames.has(local)) return never(name, REASON.moduleVar);
    const k = listedConstant(c.constsByName, local, decl);
    if (k === undefined) return never(name, unlistedReason(decl));
    const t = hostTypeOf(k.type, c.structs);
    if ('none' in t) return never(name, t.none);
    return { kind: 'const', name, const: local, type: t };
  }

  if (isEnumDeclaration(decl)) {
    const members: [string, number][] = [];
    for (const mem of decl.members) {
      if (!isIdentifier(mem.name)) return never(name, REASON.unknown);
      const k = c.constsByName.get(constantNameOf(decl, mem.name.text));
      if (k === undefined || typeof k.cpuValue !== 'number') return never(name, REASON.unknown);
      members.push([mem.name.text, k.cpuValue]);
    }
    return { kind: 'enum', name, members };
  }

  if (isClassDeclaration(decl) || isInterfaceDeclaration(decl) || isTypeAliasDeclaration(decl)) {
    const typeOnly = isClassDeclaration(decl) ? undefined : (true as const);
    if (decl.typeParameters !== undefined && decl.typeParameters.length > 0)
      return never(name, REASON.generic_type, typeOnly);
    const local = decl.name!.text;
    if (isClassDeclaration(decl)) {
      const cls = c.collected.find((x) => x.decl.name === local);
      return cls === undefined ? never(name, REASON.notStruct) : classFace(name, decl, cls, c);
    }
    const struct = structNamedBy(decl, c.collected, c.sf);
    if (struct === undefined) return never(name, REASON.notStruct, typeOnly);
    const t = hostTypeOf({ kind: 'struct', name: struct.name }, c.structs);
    if ('none' in t) return never(name, t.none, typeOnly);
    const type = t as HostType & { k: 'struct' };
    return { kind: struct.alias ? 'alias' : 'struct', name, type };
  }

  if (isModuleDeclaration(decl)) return never(name, REASON.namespace);
  return never(name, REASON.unknown);
}
