// The two readings of one `"use typeshade"` program (Rule 12.7): `compile()` and the editor.
//
// A test of a form an author can write, or of a refusal, asserts both readings of the same
// source. `bothHalves` returns them in one shape, so a test cannot read one and forget the
// other. `src/both-halves-policy.test.ts` requires a test that reads `compile()`'s diagnostics
// to read the editor too.

import { compile, type CompileOptions } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';

/** The two readings of one program. A diagnostic is written `source code: text`. */
export interface BothHalves {
  /** What `compile()` returned. */
  readonly result: ReturnType<typeof compile>;
  /** The error diagnostics of `compile()`, each `typeshade TS8xxx: text`. */
  readonly compiler: readonly string[];
  /** The diagnostics of the language service, each `typeshade TS8xxx: text` or
   *  `typescript NNNN: text`. */
  readonly editor: readonly string[];
  readonly editorWarnings: readonly string[];
  /** The hover text at the first occurrence of `needle` in the source, or `undefined`. */
  hover(needle: string): string | undefined;
}

/** Options of {@link bothHalves}. */
export interface BothHalvesOptions {
  /** The name both halves read the source under. Default: `a.shade.ts`. */
  readonly fileName?: string;
  /** Further options of `compile()`. */
  readonly compile?: Omit<CompileOptions, 'fileName'>;
  readonly allowedWarnings?: readonly string[];
}

export const NO_LIBRARY_WARNING =
  'Backend emit failed: the module has a checked cast or a recursive call';

/** Reads `source` with `compile()` and with the language service. */
export function bothHalves(source: string, options: BothHalvesOptions = {}): BothHalves {
  const fileName = options.fileName ?? 'a.shade.ts';
  const result = compile(source, { ...options.compile, fileName });
  const readDocument = options.compile?.readDocument;
  const service = createTypeshadeLanguageService(readDocument ? { readDocument } : {});
  service.openDocument(fileName, source);
  const editor = service.getDiagnostics(fileName);
  const line = (d: (typeof editor)[number]): string =>
    `${d.source} ${String(d.code)}: ${d.message}`;
  return {
    result,
    compiler: result.diagnostics
      .filter((d) => d.category === 'error')
      .map((d) => `typeshade ${d.code}: ${d.message}`),
    editor: editor.map(line),
    editorWarnings: editor
      .filter((d) => d.source === 'typeshade' && d.severity === 'warning')
      .map(line),
    hover(needle) {
      const offset = source.indexOf(needle);
      if (offset < 0) throw new Error(`bothHalves.hover: "${needle}" is not in the source`);
      const before = source.slice(0, offset).split('\n');
      return service.getHover(fileName, {
        line: before.length - 1,
        character: before[before.length - 1]!.length,
      })?.contents;
    },
  };
}

/** Both halves take `source`: returns the readings, or throws with the half that refused. */
export function bothTake(source: string, options: BothHalvesOptions = {}): BothHalves {
  const halves = bothHalves(source, options);
  const allowed = options.allowedWarnings ?? [];
  const isAllowed = (d: (typeof halves.result.diagnostics)[number]): boolean =>
    d.category === 'warning' && allowed.some((a) => d.code === a || d.message.startsWith(a));
  const written = (d: (typeof halves.result.diagnostics)[number]): string =>
    `typeshade ${d.code}: ${d.message}`;
  const all = halves.result.diagnostics.filter((d) => !isAllowed(d)).map(written);
  if (all.length > 0) throw new Error(`compile() reported:\n${all.join('\n')}`);
  const expected = new Set(halves.result.diagnostics.filter(isAllowed).map(written));
  const unexpected = halves.editor.filter(
    (line) => !(expected.has(line) && halves.editorWarnings.includes(line)),
  );
  if (unexpected.length > 0) throw new Error(`the editor reported:\n${unexpected.join('\n')}`);
  return halves;
}

/** Both halves refuse `source` with exactly `sentences` (one sentence, or a list), under `code`
 *  (Rule 12.5): returns the readings, or throws with the half that differs. */
export function bothRefuse(
  source: string,
  code: string,
  sentences: string | readonly string[],
  options: BothHalvesOptions = {},
): BothHalves {
  const halves = bothHalves(source, options);
  const want = (typeof sentences === 'string' ? [sentences] : sentences).map(
    (s) => `typeshade ${code}: ${s}`,
  );
  const differs = (got: readonly string[]): boolean =>
    got.length !== want.length || got.some((g, i) => g !== want[i]);
  const show = (lines: readonly string[]): string =>
    lines.length === 0 ? '  (nothing)' : lines.map((l) => `  ${l}`).join('\n');
  if (differs(halves.compiler)) {
    throw new Error(`compile() reported:\n${show(halves.compiler)}\nexpected:\n${show(want)}`);
  }
  if (differs(halves.editor)) {
    throw new Error(`the editor reported:\n${show(halves.editor)}\nexpected:\n${show(want)}`);
  }
  return halves;
}

interface Diagnosed {
  readonly diagnostics: readonly { category: string; code?: string; message: string }[];
}

export function withEditor<A extends unknown[], R extends Diagnosed>(
  read: (source: string, ...rest: A) => R,
): (source: string, ...rest: A) => R {
  return (source, ...rest) => {
    const result = read(source, ...rest);
    const editor = bothHalves(source).editor;
    const missing = result.diagnostics
      .filter((d) => d.category === 'error')
      .map((d) => `typeshade ${d.code ?? ''}: ${d.message}`)
      .filter((line) => !editor.includes(line));
    if (missing.length > 0) {
      throw new Error(
        `the editor did not report:\n${missing.join('\n')}\nit reported:\n${editor.join('\n')}`,
      );
    }
    return result;
  };
}
