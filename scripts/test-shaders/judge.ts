// The verdict of the test shader gate, apart from the browser, so that a test can hold it.
import type { Corpus, Shader } from './corpus.js';
import type { KnownRefusal } from './known.js';

/** What the page answered for a shader. `unsupported` names what this adapter does not have. */
export interface ShaderVerdict {
  readonly errors: readonly string[];
  readonly unsupported?: string;
}

export interface Judgement {
  /** One text for each failure of the gate, with the program and the compiler's message. */
  readonly failures: readonly string[];
  readonly accepted: number;
  readonly unsupported: ReadonlyMap<string, number>;
  readonly known: number;
}

const TARGET = { wgsl: 'WGSL on Tint', glsl: 'GLSL ES 3.00 on WebGL2' } as const;
const BY = { wgsl: 'tint', glsl: 'webgl2' } as const;

const indent = (text: string): string => text.trimEnd().replace(/^/gm, '      ');

function report(shader: Shader, errors: readonly string[]): string {
  const from = shader.from[0]!;
  const others = shader.from.length - 1;
  const text = shader.code ?? [shader.vertex, shader.fragment].filter(Boolean).join('\n');
  return [
    `FAIL ${from.at}${others > 0 ? ` and ${others} more` : ''}: ${TARGET[shader.kind]} refuses it`,
    ...errors.map((e) => `    ${e.trim()}`),
    '    the program:',
    indent(from.source),
    `    the ${shader.kind.toUpperCase()}:`,
    indent(text),
  ].join('\n');
}

const covers = (k: KnownRefusal, shader: Shader, errors: readonly string[]): boolean =>
  k.by === BY[shader.kind] &&
  shader.from.some((p) => p.test === k.test) &&
  errors.some((e) => e.includes(k.message));

/** Judge every shader. A listed refusal that no longer happens in a test file that ran is stale. */
export function judge(
  corpus: Corpus,
  shaders: readonly Shader[],
  verdicts: readonly ShaderVerdict[],
  known: readonly KnownRefusal[],
): Judgement {
  if (verdicts.length !== shaders.length)
    throw new Error(`${shaders.length} shaders and ${verdicts.length} verdicts`);
  const failures: string[] = [];
  const unsupported = new Map<string, number>();
  const used = new Set<KnownRefusal>();
  let accepted = 0;
  let listed = 0;
  shaders.forEach((shader, at) => {
    const verdict = verdicts[at]!;
    if (verdict.unsupported !== undefined) {
      unsupported.set(verdict.unsupported, (unsupported.get(verdict.unsupported) ?? 0) + 1);
      return;
    }
    if (verdict.errors.length === 0) {
      accepted += 1;
      return;
    }
    const entries = known.filter((k) => covers(k, shader, verdict.errors));
    for (const k of entries) used.add(k);
    if (entries.length > 0) listed += 1;
    else failures.push(report(shader, verdict.errors));
  });
  for (const k of known)
    if (!used.has(k) && corpus.ran.has(k.test))
      failures.push(
        `FAIL ${k.test} is listed in scripts/test-shaders/known.ts for "${k.message}" on ${k.by}, ` +
          'and no shader of it is refused so. Remove the entry.',
      );
  return { failures, accepted, unsupported, known: listed };
}

/** The smallest numbers a run may collect: `share` of the files that call `compile()` themselves
 *  have a recorded program, and a run of the whole suite has `shaders` distinct texts. */
export interface Floor {
  readonly share: number;
  readonly wgsl: number;
  readonly glsl: number;
}

/** What says that the collection went quiet. `expected` holds the files that ran and that call `compile()`. */
export function quiet(
  corpus: Corpus,
  shaders: readonly Shader[],
  expected: readonly string[],
  whole: boolean,
  floor: Floor,
): string[] {
  if (corpus.ran.size === 0)
    return ['FAIL the collection is empty: no test file ran under the recorder'];
  const said: string[] = [];
  const recorded = new Set(corpus.programs.map((p) => p.test));
  const silent = expected.filter((f) => !recorded.has(f));
  const share = expected.length === 0 ? 1 : 1 - silent.length / expected.length;
  if (share < floor.share && silent.length > 2)
    said.push(
      `FAIL the collection went quiet: ${expected.length - silent.length} of ${expected.length} ` +
        `test files that call compile() have a program (floor ${floor.share * 100}%). Without one:\n` +
        silent
          .slice(0, 20)
          .map((f) => `    ${f}`)
          .join('\n'),
    );
  if (whole)
    for (const kind of ['wgsl', 'glsl'] as const) {
      const count = shaders.filter((s) => s.kind === kind).length;
      if (count < floor[kind])
        said.push(
          `FAIL the collection shrank: ${count} distinct ${kind.toUpperCase()} texts from the whole ` +
            `suite, and the floor is ${floor[kind]}`,
        );
    }
  return said;
}
