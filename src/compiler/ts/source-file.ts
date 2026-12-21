// Implements: Rule 7.10
// Implements: Rule 8.1 (docs/language-design.md; traced in reqs/): an entry point is a function

import {
  beginUseInference,
  beginUseInferencePass,
  callersSwitchedOff,
  endUseInferencePass,
  switchCallersOff,
} from './use-inference.js';
import {
  compilingCheckedEdit,
  markProjectedAnnotations,
  reportAbstractDivisions,
  resetAbstractConsts,
  abstractConstFacts,
  exportedConstantNames,
  markExportedConstants,
} from './abstract-const.js';
import { withoutKernelLoops } from './lower/kernel-methods.js';
import { ScriptKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from './program/source-file.js';
import { withSourceUnit } from './program/compile-unit.js';
import type { ParsedSource, SourceUnit } from './program/compile-unit.js';
import { parsedSourceOf } from './program/parse-diagnostics.js';
import { withTypeQueries } from './type-map/type-queries.js';
import { giveHostNames } from './source-file/give-host-names.js';
import type {
  BindingDecl,
  ConstDecl,
  DeclarableCapability,
  FuncDecl,
  ModuleDecl,
  ModuleVarDecl,
  OverrideDecl,
} from '../../core/ir/nodes.js';
import { refuseStageCalls, stageCallOf } from './stage-call.js';
import { refuseQualifierTypes, refuseRemovedQualifiers } from './decorated-form.js';
import { warnMigrationForms } from './migration-warnings.js';
import { emitWgslKept } from './source-file/wgsl-lowered.js';
import { reportMisplacedDirective } from './source-file/misplaced-directive.js';
import { settleLargeZeros } from './large-zero/settle.js';
import { kernelLoopDiagnostics } from './kernel-loops.js';
import { arrayLimitDiagnostics } from './array-limits/module-check.js';
import { findUseTypeshadeDirective, hasUseTypeshadeDirective, USE_TYPESHADE } from './directive.js';
import { lowerSourceFunctions } from './lower/function.js';
import { settleAll, settleLoweredStorageAccess } from './tagged/settle.js';
import { withCapNotes } from './source-file/cap-notes.js';
import { applyCells } from './function-values/cells/apply.js';
import { sequenceEffects } from './sequence.js';
import { analyzeSemantics, reportUndeclaredValues } from './semantic.js';
import { collectModuleConsts } from './module-const.js';
import { collectBindings } from './bindings.js';
import { collectOverrides } from './overrides.js';
import { collectModuleVars } from './module-vars.js';
import { lowerCallCycles } from './recursion-lowering.js';
import { separateModuleVars } from './module-var-names.js';
import { collectStructs, emittedStructDecls } from './structs/with-shapes.js';
import type { DeclaredSymbol, LoweredExpression } from './symbols.js';
import { closeExpressionTable, openExpressionTable, recordAbstractConstTable } from './symbols.js';
import { orderedStructDecls, typesOfFunctions, usedOptionalDecls } from './optional.js';
import { optionalHelpersOf } from './optional/helpers.js';
import { TS_CODES } from './codes.js';
import {
  backendDiagnostic,
  diagnosticAtSpan,
  dropRepeatedDiagnostics,
  sortDiagnosticsByPosition,
  makeDiagnostic,
  syntaxDiagnostics,
} from './diagnostic.js';
import { collectEnables } from './enables.js';
import { hasModuleReference } from './link.js';
import type {
  HostedCompile,
  LinkedCompile,
  ProgramCompile,
  ProgramOptions,
} from './source-file/program-types.js';
import { uniformityViolations } from '../../core/passes/uniformity.js';
import { reasonKey, rewriteDerivatives } from '../../core/passes/derivative-rewrite.js';
import { checkBuiltinTypeForms } from './builtin-type-form.js';
import { giveEntryLocations } from './entry-locations.js';
import { interstageMismatches } from '../../core/passes/lint/rules/interstage-io.js';
import { authorTypeText, withWrittenStructs } from './written-context.js';
import { uniformityMessage, unreachedMessage } from './source-file/uniformity.js';
import { calleesAsWritten } from './source-file/callees-as-written.js';
import type { CollectedStruct } from './struct-model.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { compileLinked } from './source-file/compile-linked.js';

export type { TsCompilerDiagnostic } from './diagnostic.js';

/** Options controlling compilation of a TypeShade TypeScript source string. */
export interface CompileTsSourceOptions {
  readonly fileName?: string | undefined;
  /** When `true` (the default), a file without the `"use typeshade"` directive gets one
   * `MISSING_DIRECTIVE` error diagnostic and an otherwise empty result, so a caller cannot
   * mistake a file that never opted in for a program that compiled to nothing. Pass `false`
   * for a probe that only wants `hasDirective` (the language service's navigation and semantic
   * tokens do): the same empty result comes back with no diagnostic. */
  readonly requireDirective?: boolean | undefined;
  /** When `false`, skips `packModule`/WGSL emission entirely: the front end still parses,
   * analyzes and lowers to IR, but `CompileTsSourceResult.wgsl` is always `undefined`. The
   * language service's diagnostics analysis uses this so `getDiagnostics` never produces
   * shader text (design doc §8). Defaults to `true`, the pre-existing behavior. */
  readonly emit?: boolean | undefined;
  /** A pre-parsed source file to analyze instead of parsing `source` again — the language
   * service passes its own TypeScript program's `SourceFile` here so `getDiagnostics` runs on
   * the exact node identities the program already built, never a second parse (design doc §5,
   * §8). `source` must still be given (some callers, and every existing one, use it as the
   * text and never set this); when set, `source` is not re-parsed and `options.fileName` is
   * ignored in favor of `sourceFile.fileName`. */
  readonly sourceFile?: SourceFile | undefined;
  /** When `true`, report the DEPRECATION warnings for spellings whose meaning is scheduled to
   * change (Rule 13.10). No window is open today, so the flag reports nothing: change 0134
   * retired the one warning it had. Off by default, and off is the whole of the compiler's
   * behaviour: the flag adds warnings and moves no emitted byte, so a build that turns it on
   * and a build that does not produce the same shader. */
  readonly deprecations?: boolean | undefined;
  /** No effect since change 0070, which spells a name a target reserves afresh instead of refusing
   *  it. Kept so that a caller that passes it still compiles. */
  readonly checkReservedNames?: boolean | undefined;
  /** Reads a file this source imports (Rule 3.9, surface §68): its text, or `undefined` when
   *  there is none, and a package's `package.json`, which the default `resolveImport` reads.
   *  The source and every shader file it imports, directly or through another, are compiled as
   *  one program into one module. Without it nothing is read, a source with no import compiles
   *  as it always has, and an import is `TS8072`. */
  readonly readDocument?: ((fileName: string) => string | undefined) | undefined;
  /** The file a specifier written in `fromFile` names, or `undefined` when it names none. The
   *  default is the rule the language service resolves an import by: relative to the importing
   *  file, `.js` and `.mjs` read as `.ts`, and `.ts` appended to any other path; any other
   *  specifier a package, found in `node_modules` through `readDocument` (surface §68). */
  readonly resolveImport?:
    ((fromFile: string, specifier: string) => string | undefined) | undefined;
}

/** The result of compiling a TypeShade TypeScript source string, including IR and optional WGSL. */
export interface CompileTsSourceResult {
  readonly hasDirective: boolean;
  readonly funcs: readonly FuncDecl[];
  readonly diagnostics: readonly TsCompilerDiagnostic[];
  readonly sourceFile: SourceFile;
  readonly consts: readonly ConstDecl[];
  readonly bindings: readonly BindingDecl[];
  readonly structs: readonly CollectedStruct[];
  /** Every `override<T>` the module declares — WGSL specialization constants, which the
   *  pipeline sets and no pass folds. Empty for a module that declares none. */
  readonly overrides: readonly OverrideDecl[];
  /** Every module variable (`let x: workgroup<T>`, `let y: T = init`, §24) the module
   *  declares. Empty for a module that declares none. */
  readonly vars: readonly ModuleVarDecl[];
  /** The capabilities the file's `"enable <extension>";` directives turn on (§50), by neutral
   *  id. Empty for a file that enables nothing, which is most; the two extension-gated
   *  `@builtin(...)` ids do not need one, since `requiredCaps` derives their capability from
   *  the use. */
  readonly enables: readonly DeclarableCapability[];
  /** Every name the front end declared while lowering `sourceFile`, with the `ShaderType` it
   *  gave it and the UTF-16 span of the declared name: the table an editor answers "what type
   *  is this symbol" from, since TypeScript infers plain `number` for a numeric literal that
   *  the compiler types `f32`. Empty when nothing was lowered (no directive, a parse error).
   *  A side output: nothing here feeds lowering, the IR or emitted text. See `DeclaredSymbol`. */
  readonly symbols: readonly DeclaredSymbol[];
  /** Every expression the front end lowered in `sourceFile`, with the `ShaderType` it gave it
   *  and its UTF-16 span, in source order: the table an editor's own type for an expression is
   *  held to (Rule 12.7, 0015). A span lowered to two types is left out, and a refused
   *  expression records nothing. Empty when nothing was lowered. A side output, like `symbols`:
   *  nothing here feeds lowering, the IR or emitted text. See `LoweredExpression`. */
  readonly expressions: readonly LoweredExpression[];
  readonly wgsl?: string | undefined;
}

/**
 * Compile a TypeScript source string through the TypeShade authoring pipeline.
 *
 * A source without the `"use typeshade"` directive returns `hasDirective: false`, no
 * functions and one `MISSING_DIRECTIVE` error (unless `options.requireDirective` is `false`).
 * `wgsl` is present only when the file lowered at least one function with no error diagnostic
 * and `options.emit` is not `false`; a backend that throws on such a module is reported as a
 * `BACKEND` error diagnostic and leaves `wgsl` undefined.
 */
export function compileTsSource(
  source: string,
  options: CompileTsSourceOptions = {},
): CompileTsSourceResult {
  return compileTsProgram(source, options).result;
}

const linkedCompiles = new WeakMap<CompileTsSourceResult, LinkedCompile>();

export function linkedCompileOf(result: CompileTsSourceResult): LinkedCompile | undefined {
  return linkedCompiles.get(result);
}

export function compileTsProgram(source: string, options: ProgramOptions = {}): HostedCompile {
  if (options.unit !== undefined) return compileUnit(options.unit, options);
  if (options.sourceFile !== undefined)
    return compileParsed(parsedSourceOf(options.sourceFile), options);
  return withSourceUnit(options.fileName ?? 'typeshade-input.ts', source, (unit) =>
    compileUnit(unit, options),
  );
}

function compileUnit(unit: SourceUnit, options: ProgramOptions): HostedCompile {
  return withTypeQueries(unit, () => compileParsed(unit, options));
}

function compileParsed(parsed: ParsedSource, options: ProgramOptions): HostedCompile {
  const compiled = withWrittenStructs(() => compileOneSource(parsed, options));
  giveHostNames(compiled, parsed);
  return { ...compiled, hostName: parsed.hostName };
}

const MAX_INFERENCE_PASSES = 16;

function compileOneSource(parsed: ParsedSource, options: ProgramOptions): ProgramCompile {
  const sourceFile = parsed.sourceFile;
  beginUseInference(sourceFile);
  for (let pass = 1; ; pass++) {
    const outer = beginUseInferencePass(sourceFile);
    let compiled: ProgramCompile;
    try {
      compiled = compileOnePass(options, parsed);
    } finally {
      endUseInferencePass(outer);
    }
    if (!settleAll(sourceFile, compiled.result) || callersSwitchedOff(sourceFile)) {
      return callersSwitchedOff(sourceFile) ? withCapNotes(compiled, sourceFile) : compiled;
    }
    if (pass >= MAX_INFERENCE_PASSES) switchCallersOff(sourceFile);
  }
}

function compileOnePass(options: ProgramOptions, parsed: ParsedSource): ProgramCompile {
  const sourceFile = parsed.sourceFile;
  const diagnostics: TsCompilerDiagnostic[] = [];
  const symbols: DeclaredSymbol[] = [];
  const directive = findUseTypeshadeDirective(sourceFile);
  const hasDirective = directive !== undefined;
  const empty = {
    hasDirective: false,
    funcs: [],
    diagnostics,
    sourceFile,
    consts: [],
    bindings: [],
    structs: [] as CollectedStruct[],
    overrides: [] as OverrideDecl[],
    vars: [] as ModuleVarDecl[],
    enables: [] as DeclarableCapability[],
    symbols,
    expressions: [] as LoweredExpression[],
  };

  if (!hasDirective) {
    const result = { ...empty } as CompileTsSourceResult;
    if (options.requireDirective ?? true) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          undefined,
          `Missing "${USE_TYPESHADE}" directive. Add "${USE_TYPESHADE}"; at the top level to mark this file for TypeShade compilation.`,
          TS_CODES.MISSING_DIRECTIVE,
        ),
      );
    }
    return { result };
  }
  const syntax = syntaxDiagnostics(sourceFile, parsed.syntaxErrors);
  if (syntax.length > 0) {
    diagnostics.push(...syntax);
    return { result: { ...empty, hasDirective: true } };
  }

  if (hasModuleReference(sourceFile) || (options.roots?.length ?? 0) > 0) {
    const compiled = compileLinked(parsed, options, diagnostics, compileTsProgram);
    if (compiled.linked !== undefined) linkedCompiles.set(compiled.result, compiled.linked);
    return compiled;
  }

  reportMisplacedDirective(sourceFile, directive, diagnostics);
  openExpressionTable(sourceFile);
  resetAbstractConsts(sourceFile);
  analyzeSemantics(sourceFile, diagnostics);
  const enables = collectEnables(sourceFile, diagnostics);
  refuseStageCalls(sourceFile, diagnostics);
  checkBuiltinTypeForms(sourceFile, diagnostics);
  const structs = collectStructs(sourceFile, diagnostics, symbols);
  const bindings = collectBindings(
    sourceFile,
    diagnostics,
    symbols,
    0,
    emittedStructDecls(structs),
  );
  const consts = collectModuleConsts(sourceFile, diagnostics, symbols, emittedStructDecls(structs));
  const glslNames = new Set<string>([
    ...structs.flatMap((s) => s.decl.fields.map((f) => f.name)),
    ...bindings.map((b) => b.name),
  ]);
  const overrides = collectOverrides(sourceFile, diagnostics, symbols, glslNames);
  let vars = collectModuleVars(
    sourceFile,
    diagnostics,
    symbols,
    consts,
    emittedStructDecls(structs),
    overrides,
  );
  reportCrossDeclarationCollisions(sourceFile, diagnostics, consts, bindings, overrides, vars);
  vars = separateModuleVars(sourceFile, vars, [...consts, ...bindings, ...overrides]);
  const funcs = withoutKernelLoops(
    lowerSourceFunctions(
      sourceFile,
      diagnostics,
      consts,
      bindings,
      structs,
      symbols,
      overrides,
      vars,
    ),
  );
  vars = [...vars, ...applyCells(sourceFile, funcs, diagnostics)];
  giveEntryLocations(sourceFile, diagnostics, structs, funcs);
  settleLoweredStorageAccess(sourceFile, { funcs, bindings, symbols }, diagnostics);
  funcs.unshift(...optionalHelpersOf(funcs));
  const optionals = usedOptionalDecls([
    ...typesOfFunctions(funcs),
    ...structs.flatMap((s) => s.decl.fields.map((f) => f.type)),
  ]);
  structs.splice(
    0,
    structs.length,
    ...orderedStructDecls(structs, optionals, (decl) => ({
      decl,
      packing: 'wgsl' as const,
      spelling: 'interface' as const,
    })),
  );
  const builtIfs = sequenceEffects(
    {
      consts: [...consts],
      structs: emittedStructDecls(structs),
      bindings: [...bindings],
      funcs,
      overrides: [...overrides],
      vars: [...vars],
    },
    sourceFile,
    diagnostics,
  );
  for (const m of interstageMismatches(emittedStructDecls(structs), funcs, authorTypeText)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        entryDeclaration(sourceFile, m.fragment),
        m.message,
        TS_CODES.STRUCT_FIELD,
      ),
    );
  }
  const shape = (): ModuleDecl => ({
    consts: [...consts],
    structs: emittedStructDecls(structs),
    bindings: [...bindings],
    funcs: [...funcs],
    overrides: [...overrides],
    vars: [...vars],
  });
  diagnostics.push(...arrayLimitDiagnostics(shape(), sourceFile, symbols));
  if (!compilingCheckedEdit()) {
    const rewrite = rewriteDerivatives(shape(), {
      builtIfs,
      calleeText: calleesAsWritten(sourceFile, funcs),
    });
    if (rewrite.module.funcs !== funcs) funcs.splice(0, funcs.length, ...rewrite.module.funcs);
    const calleeText = calleesAsWritten(sourceFile, funcs);
    for (const v of uniformityViolations(shape(), { builtIfs: rewrite.builtIfs, calleeText })) {
      diagnostics.push(
        diagnosticAtSpan(
          sourceFile,
          v.span,
          entryDeclaration(sourceFile, v.fn),
          v.kind === 'derivative'
            ? unreachedMessage(v, rewrite.unreached.get(reasonKey(v)) ?? { kind: 'other' })
            : uniformityMessage(v),
          TS_CODES.UNIFORMITY,
        ),
      );
    }
  }
  refuseRemovedQualifiers(sourceFile, diagnostics);
  refuseQualifierTypes(sourceFile, diagnostics);
  if (
    !compilingCheckedEdit() &&
    funcs.some((f) => f.kernel === true) &&
    !diagnostics.some((d) => d.category === 'error')
  ) {
    diagnostics.push(...kernelLoopDiagnostics(shape(), () => sourceFile));
  }
  reportUndeclaredValues(sourceFile, diagnostics);
  const exported = exportedConstantNames(sourceFile);
  reportAbstractDivisions(sourceFile, diagnostics, (text, starts) => {
    return withSourceUnit(sourceFile.fileName, text, (edited) => {
      if (starts !== undefined) markProjectedAnnotations(edited.sourceFile, starts);
      markExportedConstants(edited.sourceFile, exported);
      return compileTsProgram(text, { unit: edited, emit: false }).result.diagnostics.filter(
        (d) => d.category === 'error',
      );
    });
  });
  warnMigrationForms(sourceFile, diagnostics);
  vars = [
    ...lowerCallCycles(
      sourceFile,
      funcs,
      vars,
      emittedStructDecls(structs),
      [...consts, ...bindings, ...overrides].map((d) => d.name),
      diagnostics,
    ),
  ];
  vars = settleLargeZeros(funcs, consts, vars);
  dropRepeatedDiagnostics(diagnostics);
  sortDiagnosticsByPosition(diagnostics);
  let wgsl: string | undefined;
  const shouldEmit = options.emit ?? true;
  if (shouldEmit && funcs.length > 0 && !diagnostics.some((d) => d.category === 'error')) {
    try {
      wgsl = emitWgslKept({ consts, structs, bindings, funcs, overrides, vars, enables });
    } catch (e) {
      diagnostics.push(backendDiagnostic(sourceFile, e));
    }
  }

  recordAbstractConstTable(sourceFile, abstractConstFacts(sourceFile));
  return {
    result: {
      hasDirective: true,
      funcs,
      diagnostics,
      sourceFile,
      consts,
      bindings,
      structs,
      overrides,
      vars,
      enables,
      symbols,
      expressions: closeExpressionTable(sourceFile),
      wgsl,
    },
  };
}

/** Return whether a TypeScript source string opts into TypeShade with the "use typeshade" directive. */
export function isTypeshadeSource(source: string, fileName = 'check.ts'): boolean {
  if (!source.includes(USE_TYPESHADE)) return false;
  const sf = parseSourceFile(fileName, source, ScriptKind.TS);
  return hasUseTypeshadeDirective(sf);
}

export function reportCrossDeclarationCollisions(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  consts: readonly { readonly name: string }[],
  bindings: readonly { readonly name: string }[],
  overrides: readonly { readonly name: string }[],
  vars: readonly { readonly name: string }[] = [],
): void {
  const kindOf = new Map<string, string>();
  for (const [kind, list] of [
    ['a module const', consts],
    ['a resource', bindings],
    ['an override', overrides],
    ['a module variable', vars],
  ] as const) {
    for (const d of list) {
      const prev = kindOf.get(d.name);
      if (prev !== undefined && prev !== kind) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            undefined,
            `"${d.name}" is declared as ${prev} and as ${kind}; one module-scope name means one thing.`,
            TS_CODES.DUPLICATE_SYMBOL,
          ),
        );
      } else kindOf.set(d.name, kind);
    }
  }
}

function entryDeclaration(sourceFile: SourceFile, name: string): Node | undefined {
  return sourceFile.statements.find(
    (st) =>
      (isFunctionDeclaration(st) && st.name?.text === name) ||
      stageCallOf(st)?.declaration.name.text === name,
  );
}
