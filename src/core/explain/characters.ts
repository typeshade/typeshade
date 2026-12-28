import { glslEs300Backend } from '../backends/glsl/backend.js';
import { emitGlslEntry } from '../backends/glsl/entry.js';
import { entryGlobals, isEntry, stageScope } from '../backends/glsl/stage-scope.js';
import { wgslBackend } from '../backends/wgsl.js';
import { withDeclaredFns } from '../emit.js';
import type { FuncDecl, ModuleDecl } from '../ir/index.js';
import { fnWrites } from '../passes/effects.js';
import type { Owner } from './owners.js';
import { glslHelpersIn } from './glsl-helpers.js';
import type { Shares, Write, WrittenText } from './shares.js';

export interface Characters {
  readonly total: number;
  readonly unmarked: number;
  readonly ofFunction: ReadonlyMap<Owner, number>;
}

export const OTHER_TEXT =
  'internal error of typeshade explain: the text that it counted for a function is not in the ' +
  'emitted program, so the report would be wrong. Nothing is reported.';

const wholeText = (text: string): WrittenText => ({ text, length: text.length });

export const wgslWriter = (module: ModuleDecl): Write => {
  return (f) => wholeText(withDeclaredFns(module, () => wgslBackend.emitFunc(f)));
};

const BEFORE_MAIN = '\n\n';

function entryText(declarationsAndFunctions: string): WrittenText {
  const start = declarationsAndFunctions.startsWith('\n')
    ? 1
    : declarationsAndFunctions.indexOf('\n\n') + 2;
  const text = declarationsAndFunctions.slice(start);
  const twoFunctions = text.includes(`${BEFORE_MAIN}void main() {`);
  return { text, length: text.length - (twoFunctions ? BEFORE_MAIN.length : 0) };
}

export function glslWriter(module: ModuleDecl, entry: FuncDecl): Write {
  const structs = new Map(module.structs.map((s) => [s.name, s]));
  const globals = entryGlobals(module, stageScope(module, [entry]));
  const writes = fnWrites(module);
  return (f) =>
    withDeclaredFns(module, () =>
      isEntry(f)
        ? entryText(emitGlslEntry(f, structs, writes, undefined, globals))
        : wholeText(glslEs300Backend.emitFunc(f)),
    );
}

export function charactersOf(shares: readonly Shares[], program: string | undefined): Characters {
  const ofFunction = new Map<Owner, number>();
  const helpers = program === undefined ? [] : glslHelpersIn(program);
  let total = helpers.reduce((n, text) => n + text.length, 0);
  let unmarked = 0;
  for (const share of shares) {
    if (program !== undefined && !program.includes(share.text)) throw new Error(OTHER_TEXT);
    total += share.length;
    unmarked += share.unmarked;
    for (const [owner, n] of share.characters)
      ofFunction.set(owner, (ofFunction.get(owner) ?? 0) + n);
  }
  return { total, unmarked, ofFunction };
}
