// The shaders that the test suite makes `compile()` emit, as the recorder
// (`scripts/test-shaders/record.ts`) writes them and the gate (`scripts/test-shaders.ts`) reads them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The variable that names the folder of the records. Without it nothing is recorded. */
export const RECORD_DIR = 'TYPESHADE_TEST_SHADERS';

/** One accepted program of one test file. */
export interface ProgramRecord {
  /** The test file, relative to the root, and the line of its call when the stack shows it. */
  readonly test: string;
  readonly at: string;
  readonly source: string;
  readonly wgsl: string;
  /** The render stages that the module declares, so that both texts are programs. */
  readonly stages: readonly ('vertex' | 'fragment')[];
  readonly vertex?: string;
  readonly fragment?: string;
  readonly library?: string;
  /** Set when the host's own shader text supplies a symbol, so the text alone is no program. */
  readonly hostSymbols?: true;
}

export type RecordLine = { readonly ran: string } | ProgramRecord;

export interface Corpus {
  /** The test files that ran under the recorder. */
  readonly ran: ReadonlySet<string>;
  readonly programs: readonly ProgramRecord[];
}

export function parseRecords(texts: Iterable<string>): Corpus {
  const ran = new Set<string>();
  const programs: ProgramRecord[] = [];
  for (const text of texts)
    for (const line of text.split('\n')) {
      if (line === '') continue;
      const record = JSON.parse(line) as RecordLine;
      if ('ran' in record) ran.add(record.ran);
      else programs.push(record);
    }
  return { ran, programs };
}

export function readRecords(dir: string): Corpus {
  const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) =>
    f.endsWith('.jsonl'),
  );
  return parseRecords(files.map((f) => readFileSync(join(dir, f), 'utf8')));
}

export const HOST_HEADER = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
const HOST_MAIN = 'out vec4 _gate;\nvoid main() { _gate = vec4(0.0); }\n';

/** A text to judge, with every test that emits it. */
export interface Shader {
  readonly kind: 'wgsl' | 'glsl';
  /** The WGSL of a `wgsl` shader. */
  readonly code?: string;
  /** The stages of a `glsl` shader. It is linked when it has both. */
  readonly vertex?: string;
  readonly fragment?: string;
  readonly from: ProgramRecord[];
}

export interface Shaders {
  readonly shaders: readonly Shader[];
  /** The programs left out because the host's own text supplies a symbol of theirs. */
  readonly hostSymbols: number;
}

/** Each distinct text once, whatever the number of tests that emit it. */
export function shadersOf(programs: readonly ProgramRecord[]): Shaders {
  const byText = new Map<string, Shader>();
  const add = (key: string, shader: Omit<Shader, 'from'>, from: ProgramRecord): void => {
    const known = byText.get(key);
    if (known !== undefined) known.from.push(from);
    else byText.set(key, { ...shader, from: [from] });
  };
  let hostSymbols = 0;
  for (const p of programs) {
    if (p.hostSymbols === true) {
      hostSymbols += 1;
      continue;
    }
    add(`w${p.wgsl}`, { kind: 'wgsl', code: p.wgsl }, p);
    const vertex = p.stages.includes('vertex') ? p.vertex : undefined;
    const fragment =
      p.library !== undefined
        ? `${HOST_HEADER}${p.library}\n${HOST_MAIN}`
        : p.stages.includes('fragment')
          ? p.fragment
          : undefined;
    if (vertex === undefined && fragment === undefined) continue;
    add(
      `g${vertex ?? ''}\0${fragment ?? ''}`,
      {
        kind: 'glsl',
        ...(vertex === undefined ? {} : { vertex }),
        ...(fragment === undefined ? {} : { fragment }),
      },
      p,
    );
  }
  return { shaders: [...byText.values()], hostSymbols };
}

/** Whether the text of a test file calls `compile()` itself on a `"use typeshade"` source. */
export function callsCompile(text: string): boolean {
  return (
    /["']use typeshade["']/.test(text) &&
    /import \{[^}]*\bcompile\b[^}]*\} from '[^']*compiler\/ts\/compile\.js'|import \{[^}]*\bcompile\b[^}]*\} from '\.{1,2}\/compile\.js'/.test(
      text,
    )
  );
}
