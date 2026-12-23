import type { Expression, SourceFile } from 'typescript/ast';
import { compile } from '../compiler/ts/compile.js';
import { LoweringScope } from '../compiler/ts/context.js';
import type { TsCompilerDiagnostic } from '../compiler/ts/diagnostic.js';
import type { LoweringDispatch } from '../compiler/ts/lowering-dispatch.js';

const FORWARDS = new RegExp(
  [
    'context/moved-statements',
    'context/revertible-names',
    'context\\.ts',
    'abstract-const\\.ts',
    'lower/peek',
    'lower/receiver\\.ts',
    'lower/expression\\.ts',
    'lower/counter-reading',
    'lower/optional-values/(operands|value-types)',
    'lower/expression/(literal-context|parentheses)',
    'symbols/',
  ].join('|'),
);
const FRAME = /at (?:async )?(\S+) \(.*\/src\/compiler\/ts\/([^:)]+)/;

function asker(): string {
  for (const line of (new Error().stack ?? '').split('\n')) {
    const [, name, file] = FRAME.exec(line) ?? [];
    if (name === undefined || file === undefined) continue;
    if (FORWARDS.test(file) || name.includes('anonymous')) continue;
    return `${file} ${name.split('.').at(-1)!}`;
  }
  return 'unknown';
}

const errors = Error as unknown as { stackTraceLimit: number };

type Lowering = LoweringDispatch['expression'];

export function loweredTwice(sources: readonly string[]): ReadonlyMap<string, string> {
  const pairs = new Map<string, string>();
  const written = Object.getOwnPropertyDescriptor(LoweringScope.prototype, 'lower')!;
  const withoutTrace = LoweringScope.prototype.withoutTrace;
  const limit = errors.stackTraceLimit;
  const firstAsker = new WeakMap<LoweringScope, Map<Expression, string>>();
  const watched = new WeakMap<LoweringDispatch, LoweringDispatch>();
  let dropping = 0;
  let within = 0;

  const watch =
    (lower: Lowering): Lowering =>
    (
      node: Expression,
      sourceFile: SourceFile,
      scope: LoweringScope,
      diagnostics: TsCompilerDiagnostic[],
      ...rest
    ) => {
      if (dropping > 0 || within > 0) return lower(node, sourceFile, scope, diagnostics, ...rest);
      const asked = firstAsker.get(scope) ?? new Map<Expression, string>();
      firstAsker.set(scope, asked);
      const before = asked.get(node);
      const now = asker();
      if (before === undefined) {
        asked.set(node, now);
        return lower(node, sourceFile, scope, diagnostics, ...rest);
      }
      const pair = `${before} > ${now}`;
      if (!pairs.has(pair)) pairs.set(pair, node.getText(sourceFile));
      within++;
      try {
        return lower(node, sourceFile, scope, diagnostics, ...rest);
      } finally {
        within--;
      }
    };

  errors.stackTraceLimit = 40;
  LoweringScope.prototype.withoutTrace = function <R>(this: LoweringScope, lower: () => R): R {
    dropping++;
    try {
      return withoutTrace.call(this, lower) as R;
    } finally {
      dropping--;
    }
  };
  Object.defineProperty(LoweringScope.prototype, 'lower', {
    configurable: true,
    get(this: LoweringScope): LoweringDispatch {
      const dispatch = written.get!.call(this) as LoweringDispatch;
      const known = watched.get(dispatch);
      if (known !== undefined) return known;
      const made: LoweringDispatch = {
        ...dispatch,
        expression: watch(dispatch.expression),
        lvalue: watch(dispatch.lvalue as Lowering) as LoweringDispatch['lvalue'],
      };
      watched.set(dispatch, made);
      return made;
    },
  });
  try {
    for (const source of sources) compile(source, { fileName: 'a.shade.ts' });
  } finally {
    errors.stackTraceLimit = limit;
    Object.defineProperty(LoweringScope.prototype, 'lower', written);
    Reflect.deleteProperty(LoweringScope.prototype, 'withoutTrace');
  }
  return pairs;
}
