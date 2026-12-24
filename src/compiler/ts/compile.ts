import type { ModuleDecl } from '../../core/ir/nodes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { emitModule } from '../../core/backends/wgsl.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { stageOf } from '../../core/ir/nodes.js';
import { buildGlCompute } from '../../core/passes/gl-compute.js';
import { EmitChoiceError } from '../../core/emit-choice-error.js';
import { isPortableComputeEntry } from '../../core/passes/portable-kernel.js';
import { determinismReport, type DeterminismEntry } from '../../core/passes/determinism.js';
import { compileTsProgram } from './source-file.js';
import { dropLostWritesOnError } from './lost-writes.js';
import { giveHostNamesToDiagnostics } from './source-file/give-host-names.js';
import { backendDiagnostic } from './diagnostic.js';
import { evalEntry } from './eval-entry.js';
import { externPartOf } from './host-functions/registry.js';
import { bindExterns, type HostImplementations } from '../../core/host-externs.js';
import type { ConsoleLog, ConsoleSink } from '../../core/console.js';
import { consoleBuffer } from '../../core/passes/console-buffer.js';
import { inheritSpellings } from '../../core/spelling-plan.js';
import { TS_CODES } from './codes.js';
import { emittedStructDecls } from './structs.js';
import { renderPart } from './render-part.js';
import { glslLibrary } from './glsl-library.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import type { ResourceDeclaration } from '../../core/sampler-declaration.js';
import { applyResources } from './resources/check.js';
import { atomicFallbackNotSupported } from './atomic-fallback.js';
import { atomicFallback } from '../../core/passes/atomic-fallback.js';
import { usesAtomicVec2u } from '../../core/passes/required-caps.js';
import { notInitializedCompile } from './not-initialized-results.js';
import { unlessNotInitialized } from './program/not-initialized.js';

/**
 * What `compile()` returns. The one rule behind every optional field: shader text and a
 * runnable oracle exist only for a program that compiled with no error diagnostic. A caller
 * that reads `wgsl` without checking `diagnostics` gets `undefined`, never text for a program
 * that did not compile.
 */
export interface CompileResult {
  /**
   * Every diagnostic the front end and the backends produced, in the order they were found.
   * A `"use typeshade"`-less file has exactly one, `TS8001` (`MISSING_DIRECTIVE`); a parse
   * error has only `TS8030` (`SYNTAX`) entries; a backend that threw on a program the front end
   * accepted adds one `TS8015` (`BACKEND`) entry anchored on the file's first statement: an
   * `error` when the WGSL emitter threw, a `warning` when only the GLSL emitter threw on a
   * vertex+fragment module (a binding whose GLSL lowering is not supported yet, Rule 10.5), and one
   * `warning` for each compute entry of such a module that has no WebGL2 pass program. A
   * program with no `error` entry compiled.
   */
  readonly diagnostics: readonly TsCompilerDiagnostic[];
  /**
   * The lowered IR module: the consts, structs, bindings and functions the front end built.
   * Always present. When `diagnostics` has an error the module is partial (the front end
   * stops lowering a declaration at its first error and may drop it), so it is for inspection
   * and diagnostics tooling, not for emitting.
   */
  readonly module: ModuleDecl;
  /**
   * The module's WGSL. `undefined` when any diagnostic has category `error`, including a
   * `BACKEND` error from a WGSL emitter that threw. Present otherwise, even for a module with
   * no functions (a file of consts or structs emits their declarations), and kept when only
   * the GLSL emitter failed: the WGSL is the program, GLSL a second target of it.
   */
  readonly wgsl?: string | undefined;
  /**
   * The module's GLSL ES 3.00 vertex and fragment programs. Present when no diagnostic has
   * category `error` and the GLSL emitter took the module; a module with only one render
   * stage still gets both programs (the missing stage is a header-only program). A compute
   * entry beside the render entries is not in them: it runs on WebGL2 as its pass program
   * (change 0054), and the programs hold what the render entries reach. A module the
   * GLSL backend refuses gets `undefined` here while `wgsl` is still present: silently for a
   * compute-only module, which has no vertex or fragment program (Rule 11.8, Rule 11.11), and with
   * the throw recorded as a `BACKEND` warning for a module with a `@vertex` or `@fragment` entry.
   *
   * `library` is the GLSL for a module with no stage entry, ready to paste into a host's own
   * GLSL ES 3.00 shader: its declarations and helpers, with no `#version`, no `main` and no
   * `precision <p> float;` or `precision highp int;` line. A `precision highp <T>;` line for a
   * sampler type that has no default precision comes first, because the declarations need it. The
   * host declares `#version 300 es`, `precision highp float;` and `precision highp int;` before
   * the text, and then the text is the same program as `fragment`. The host supplies each
   * resource the text declares (`emitGlslFragment(module).declares.bindings` lists them) and
   * declares no name that the text declares, among them names the author did not write (`mod_`,
   * `_fp64`, `df64_*`, `_popcnt`, `_rs_*`, `_k_*`). `library` is absent for a module with a stage entry,
   * and, with one `BACKEND` warning, for a module that needs an `#extension` line or a host
   * symbol (`externFn`, `externVar`): for those, and for `declares`, `requires` and a stage
   * scope, use `emitGlslFragment(module)`. `vertex` and `fragment` of a module with no entry stay
   * the whole-module text, which is not a program.
   */
  readonly glsl?:
    | {
        readonly vertex: string;
        readonly fragment: string;
        readonly library?: string;
      }
    | undefined;
  /**
   * The operations in `module` whose result may differ by driver: a builtin WGSL §15.7.4 gives
   * a ULP or absolute bound (`sin`, `exp`, `atan2`, `/`), one inherited from a formula the
   * driver may reassociate or fuse (`pow`, `mix`, `fma`, `fract`, the matrix products), a
   * derivative, a filtered texture read or gather, an operation the GLSL ES 3.00 spelling may
   * answer differently (`ldexp`, the `pack` builtins), and every emulated `f64` arithmetic
   * operator, rounding builtin and bounded builtin, each with the spec's bound in words, its
   * count and where it occurs. Empty when every operation has one answer, so a GPU result and
   * the CPU oracle can differ only by the oracle's own rounding. Computed on the front end's IR
   * even when `diagnostics` has an error, since a partial module still says what it uses. See
   * {@link determinismReport}.
   */
  readonly determinism: readonly DeterminismEntry[];
  /**
   * Run one function of the module on the CPU oracle: `eval('fs')` calls the fragment entry
   * with no arguments, `eval('add', [1, 2])` a helper with two. When `diagnostics` has an
   * error, every call throws an `Error` naming the first error diagnostic (file, line and
   * message), so a host that ignores `diagnostics` cannot run a broken shader on the oracle.
   * It also throws for a function name the module does not have.
   */
  readonly eval: (name: string, args?: readonly unknown[]) => unknown;
  /**
   * Where the WGSL records its `console` calls and what each entry of the buffer means, under
   * `console: 'gpu'`: the slot of the `_console` storage buffer and the site table
   * {@link decodeConsole} reads. `undefined` when the option is `'cpu'`, when the module did not
   * compile, or when no call is recorded. Surface §66.
   */
  readonly console?: ConsoleLog;
}

/**
 * How one `compile()` call is set up. Every field is optional, and the defaults are what
 * `compile(source)` did before this interface existed.
 */
export interface CompileOptions {
  /**
   * The name this source is compiled under. It is the `file` of every `SourceSpan` the
   * front end stamps on the IR, and the `fileName` of every diagnostic, so it is how a
   * consumer that holds a span says which of the author's files a statement came from.
   *
   * Defaults to `typeshade-input.ts`, the placeholder `compileTsSource` has always used for a
   * caller that named nothing. That default is fine for a compile whose output is shader
   * text, since nothing reads the name, but not for one whose output is stepped: a
   * `DebugBreakpoint` carries the path the editor knows the file by, and matches it against
   * `span.file`, so a session compiled under the placeholder silently arms no breakpoint at
   * all. An adapter that has a path should pass it.
   *
   * Nothing resolves or reads it: it is a label carried to the spans, not a path the compiler
   * opens. It is not carried verbatim, though: it becomes `ts.SourceFile.fileName`, and
   * TypeScript path-normalizes that, so `./a.ts` is stored as `a.ts` and `C:\\shaders\\a.ts`
   * as `C:/shaders/a.ts`. An adapter does not have to care: a `DebugBreakpoint`'s path is
   * normalized the same way before it is compared, so either spelling matches.
   */
  readonly fileName?: string | undefined;
  /** Host sink for `console.*` calls made by CPU/debug evaluation. */
  readonly consoleSink?: ConsoleSink | undefined;
  /**
   * The CPU implementation of each symbol that the host's shader text supplies, by its authored
   * name: a function for a `declare function`, a value for a `declare const x: extern<T>` (Rule
   * 6.12). {@link CompileResult.eval} uses it, and the emitted WGSL and GLSL do not depend on it.
   * A value is a number, a boolean or a tuple, as Rule 8.21 takes one. It is checked and copied
   * once, when `compile()` is called, so compile again to run with another. A function gets
   * fresh copies of its arguments, and its result is checked against the declared type and rounded
   * to `f32`. A missing implementation is no diagnostic: `eval` throws it for a function that
   * reaches the symbol. A name that no file of the program declares, or a value that does not fit its
   * declaration, is a `TypeError` from `compile()` when the program has no error.
   */
  readonly externs?: HostImplementations | undefined;
  /**
   * Report DEPRECATION warnings for spellings whose meaning is scheduled to change (Rule
   * 13.10). No window is open today, so the option reports nothing.
   *
   * Off by default, and off is the whole of the compiler's behaviour: the flag adds
   * `category: 'warning'` diagnostics and moves no emitted byte, so `wgsl` and `glsl` are
   * byte-identical with it on and with it off. It is how a build finds the lines a change of
   * meaning will move, one release ahead of it.
   */
  readonly deprecations?: boolean | undefined;
  /**
   * Where a `console` call is recorded. `'cpu'`, the default, is what `compile()` always did: the
   * CPU run delivers each call to {@link CompileOptions.consoleSink}, and the WGSL and GLSL
   * record nothing, so no emitted byte depends on a console call. `'gpu'` makes the WGSL also
   * record each call a compute or fragment entry reaches, in a `_console` storage buffer the
   * compiler binds at group 0 past the module's own bindings; {@link CompileResult.console}
   * says where, and {@link decodeConsole} turns the buffer the host copies back into the same
   * events. A call the WGSL cannot record is a `TS8071` warning. GLSL ES 3.00 records nothing
   * either way. Surface §66, Rule 11.9.
   */
  readonly console?: 'cpu' | 'gpu' | undefined;
  /**
   * Reads a file this source imports (Rule 3.9, surface §68): its text, or `undefined` when
   * there is none. The source and every shader file it imports, directly or through another,
   * are one program, compiled into one module, and a diagnostic located in an imported file
   * carries that file's name and offsets. It is asked for a package's `package.json` too, which
   * the default `resolveImport` reads to find a package in `node_modules`, so a `readDocument`
   * that reads from disk follows a package with no change. Without it nothing is read: a source
   * with no import compiles as it always has, and an import is `TS8072`. The same hook as the
   * language service's `TypeshadeLanguageServiceHost.readDocument`, so both halves read one
   * program.
   */
  readonly readDocument?: ((fileName: string) => string | undefined) | undefined;
  /**
   * The file a specifier written in `fromFile` names, or `undefined` when it names none. The
   * default, which the language service applies too, resolves a relative specifier against the
   * importing file (`fileName` for the source), reads `.js` and `.mjs` as `.ts`, and appends
   * `.ts` to any other path. Any other specifier names a package: the first
   * `node_modules/<name>/package.json` from the importing file's directory up, read through
   * `readDocument`, and the file its `exports` publishes under the `typeshade` condition
   * (surface §68, change 0024). A hook passed here replaces the rule for every specifier.
   */
  readonly resolveImport?:
    ((fromFile: string, specifier: string) => string | undefined) | undefined;
  /**
   * What the host declares about its textures and samplers, by binding name (change 0181): the
   * `GPUTextureFormat` of a sampled texture, and the state of a sampler. `compile()` checks
   * each entry against the program and refuses one that does not fit (a name that is no
   * binding, a format the texture cannot take, a state WebGPU refuses). The module carries the
   * declaration, and `reflect()` and `packModule()` report it as `BindEntry.textureFormat` and
   * `BindEntry.samplerState`. The emitted WGSL and GLSL do not change.
   */
  readonly resources?: Readonly<Record<string, ResourceDeclaration>> | undefined;
  /**
   * Ask for the form of an `atomic<vec2u>` program that runs on a WebGPU device without the
   * `atomic-vec2u-min-max` feature (change 0194). Without it, `wgsl` is the native form: it
   * begins `enable atomic_vec2u_min_max;`, and `reflect()` lists the feature in
   * `optionalFeatures`. With the option on, `wgsl` is the fallback form: it has no `enable`, holds
   * each `atomic<vec2u>` as a `vec2<u32>`, appends each `atomicStoreMax` and `atomicStoreMin` to a
   * request log, and has one resolve entry for each compute entry that stores (`packModule` carries
   * both forms, and `load` picks one). A module whose fallback is not supported yet (a fragment
   * entry that stores, an unbounded loop that stores) is one `TS8099` error. A module without the
   * type compiles as it does without the option.
   */
  readonly atomicFallback?: boolean | undefined;
}

/**
 * Compile TypeShade TypeScript source into the module and generated shader outputs.
 *
 * The source must carry the `"use typeshade"` directive (`compileTsSource`'s
 * `requireDirective` default): without it the result has one `MISSING_DIRECTIVE` error and
 * nothing else. When the front end reports an error the backends are not run at all, so
 * `wgsl` and `glsl` are `undefined` and `eval` throws; a partial module is never packed into
 * shader text. When the front end reports no error, a WGSL emitter that throws anyway (a
 * literal the target cannot spell, an IR the emitter rejects) is reported as one `BACKEND`
 * error diagnostic rather than an exception, and `wgsl` and `glsl` are again `undefined`.
 * GLSL is attempted for every module whose WGSL exists; when the GLSL emitter throws on a
 * module with a render entry (a binding whose GLSL lowering is not supported yet, Rule 10.5) the module has still
 * compiled: `wgsl` stays, `glsl` is `undefined`, and the throw is one `BACKEND` diagnostic with
 * category `warning`. A compute entry beside a render entry runs on WebGL2 as its pass program
 * (change 0054, Rule 10.3), so `glsl` holds what the render entries reach, and a compute entry
 * with no pass program is one more `BACKEND` warning. A compute-only module gets
 * `glsl: undefined` with no diagnostic, since it has no vertex or fragment program to miss. See `CompileResult` for each field.
 *
 * `options.fileName` names the source; see {@link CompileOptions.fileName} for when the
 * default placeholder is not good enough.
 */
export function compile(source: string, options: CompileOptions = {}): CompileResult {
  return unlessNotInitialized(
    () => compileReady(source, options),
    (error) => notInitializedCompile(error, options.fileName),
  );
}

function compileReady(source: string, options: CompileOptions): CompileResult {
  const {
    result: r,
    hostName,
    sourceFile,
    linked,
  } = compileTsProgram(source, {
    fileName: options.fileName,
    ...(options.deprecations === true ? { deprecations: true } : {}),
    ...(options.readDocument ? { readDocument: options.readDocument } : {}),
    ...(options.resolveImport ? { resolveImport: options.resolveImport } : {}),
  });
  let module: ModuleDecl = {
    consts: [...r.consts],
    structs: emittedStructDecls(r.structs),
    bindings: [...r.bindings],
    funcs: [...r.funcs],
    overrides: [...r.overrides],
    vars: [...r.vars],
    enables: [...r.enables],
    ...externPartOf(r),
  };
  const emittedNames = new Map(linked?.linked.exports.map((e) => [e.name, e.emitted]));
  const diagnostics = [...r.diagnostics];
  if (options.resources !== undefined && !diagnostics.some((d) => d.category === 'error')) {
    const applied = applyResources(sourceFile, module, options.resources);
    module = applied.module;
    diagnostics.push(...applied.diagnostics);
  }
  let fallback: ModuleDecl | undefined;
  if (options.atomicFallback === true && usesAtomicVec2u(module)) {
    const made = atomicFallback(module);
    if ('none' in made) diagnostics.push(atomicFallbackNotSupported(sourceFile, made.none));
    else {
      inheritSpellings(made.module, module);
      fallback = made.module;
    }
  }
  const firstError = (): TsCompilerDiagnostic | undefined =>
    diagnostics.find((d) => d.category === 'error');
  const externs = firstError() ? undefined : bindExterns(module, options.externs);

  let wgsl: string | undefined;
  let glsl: CompileResult['glsl'];
  let consoleLog: ConsoleLog | undefined;
  if (!firstError()) {
    try {
      if (options.console === 'gpu') {
        const recorded = consoleBuffer(fallback ?? module);
        inheritSpellings(recorded.module, module);
        consoleLog = recorded.log;
        for (const n of recorded.notRecorded)
          diagnostics.push(notRecordedDiagnostic(n, sourceFile.fileName));
        wgsl = emitModule(recorded.module);
      } else {
        wgsl = fallback !== undefined ? emitModule(fallback) : (r.wgsl ?? emitModule(module));
      }
    } catch (e) {
      diagnostics.push(backendDiagnostic(sourceFile, e));
    }
  }
  if (wgsl !== undefined) {
    const hasRenderEntry = module.funcs.some((f) => f.stage === 'vertex' || f.stage === 'fragment');
    try {
      glsl = emitGlslStages(hasRenderEntry ? renderPart(module) : module);
    } catch (e) {
      if (hasRenderEntry) diagnostics.push(backendDiagnostic(sourceFile, e, 'warning'));
    }
    if (glsl !== undefined && !module.funcs.some((f) => stageOf(f) !== undefined)) {
      try {
        const lib = glslLibrary(module);
        if ('library' in lib) glsl = { ...glsl, library: lib.library };
        else
          diagnostics.push(
            backendDiagnostic(sourceFile, new EmitChoiceError(lib.refusal), 'warning'),
          );
      } catch (e) {
        diagnostics.push(backendDiagnostic(sourceFile, e, 'warning'));
      }
    }
    if (hasRenderEntry) {
      for (const f of module.funcs) {
        if (stageOf(f) !== 'compute' || isPortableComputeEntry(f)) continue;
        try {
          buildGlCompute(module, f.name);
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e);
          diagnostics.push(
            backendDiagnostic(
              sourceFile,
              new Error(`compute entry '${f.name}' has no WebGL2 pass program: ${why}`),
              'warning',
            ),
          );
        }
      }
    }
  }

  dropLostWritesOnError(diagnostics);
  giveHostNamesToDiagnostics(diagnostics, sourceFile.fileName, hostName);
  return {
    diagnostics,
    module,
    wgsl,
    glsl,
    determinism: determinismReport(module),
    ...(wgsl !== undefined && consoleLog !== undefined ? { console: consoleLog } : {}),
    eval: (name, args = []) => {
      const err = firstError();
      if (err) {
        const code = err.code ? ` ${err.code}` : '';
        throw new Error(
          `Cannot evaluate "${name}": the module did not compile. ` +
            `${err.fileName}:${err.line}:${err.character}${code} ${err.message}`,
        );
      }
      return evalEntry(module, emittedNames.get(name) ?? name, args, options.consoleSink, externs);
    },
  };
}

function notRecordedDiagnostic(
  n: { readonly span?: SourceSpan | undefined; readonly method: string; readonly reason: string },
  fileName: string,
): TsCompilerDiagnostic {
  const at = n.span;
  return {
    message:
      `This console.${n.method}() is not recorded on the GPU, because ${n.reason}. ` +
      `It still reaches the sink when the function runs on the CPU.`,
    fileName: at?.file ?? fileName,
    line: (at?.line ?? 0) + 1,
    character: (at?.character ?? 0) + 1,
    endLine: (at?.endLine ?? 0) + 1,
    endCharacter: (at?.endCharacter ?? 0) + 1,
    category: 'warning',
    code: TS_CODES.CONSOLE_NOT_RECORDED,
    start: at?.start ?? 0,
    length: at?.length ?? 0,
  };
}
