import { isDeepStrictEqual } from 'node:util';
import { bothHalves } from './both-halves.js';
import type { IssueForm, Observation, TrackedIssue } from './issue-cases.js';
import { engineRuns, typescriptValue } from './typescript-value.js';

const codes = (lines: readonly string[]): string[] =>
  [...new Set(lines.map((line) => line.split(':')[0]!))].sort();

export function observe(form: IssueForm): Observation {
  if (typeof form.want === 'number' && form.call === undefined) {
    throw new Error('a form that wants a value needs `call`');
  }
  try {
    return observed(form);
  } catch (error) {
    return { throws: (error instanceof Error ? error.message : String(error)).split('\n')[0]! };
  }
}

function observed(form: IssueForm): Observation {
  const halves = bothHalves(form.source);
  const compiler = codes(halves.compiler);
  const editor = codes(halves.editor.filter((line) => !halves.editorWarnings.includes(line)));
  const refused = compiler.length + editor.length > 0;
  if (refused || form.call === undefined) return { compiler, editor };
  const runs = [...engineRuns(halves.result.module!, form.call.fn, form.call.args)];
  const values = runs.map((run) => run.value);
  const distinct = values.filter((v, i) => values.findIndex((w) => Object.is(v, w)) === i);
  return { value: distinct.sort((a, b) => a - b) };
}

export function typescriptWant({ source, call }: IssueForm): number {
  if (call === undefined) throw new Error('a form that wants a value needs `call`');
  const exported = new RegExp(`export function ${call.fn}\\b`).test(source);
  const readable = exported ? source : `${source}\nexport { ${call.fn} };`;
  return typescriptValue(readable, call.fn, call.args);
}

function meets(observed: Observation, want: IssueForm['want']): boolean {
  if (typeof want === 'number') return isDeepStrictEqual(observed, { value: [want] });
  if ('compiler' in want) return isDeepStrictEqual(observed, want);
  if (want.refused === 'any') {
    return 'compiler' in observed && observed.compiler.length > 0 && observed.editor.length > 0;
  }
  const refused = [...want.refused].sort();
  return isDeepStrictEqual(observed, { compiler: refused, editor: refused });
}

const show = (value: unknown): string => JSON.stringify(value);

export function issueFailure(
  { number, path }: Pick<TrackedIssue, 'number' | 'path'>,
  form: IssueForm,
  observed: Observation,
): string | undefined {
  const fixed = `remove \`now\` in ${path}, and close #${number} when no form of it has \`now\``;
  if (form.now === undefined) {
    if (typeof form.want === 'object' && 'refused' in form.want && form.want.refused === 'any') {
      return `#${number}: state the codes of the refusal in \`want\` in ${path}: got ${show(observed)}.`;
    }
    if (meets(observed, form.want)) return undefined;
    return `regression of #${number}: got ${show(observed)}, want ${show(form.want)}.`;
  }
  if (meets(observed, form.want)) return `#${number} gives the wanted result now: ${fixed}.`;
  if (meets(form.now, form.want)) return `#${number}: \`now\` states the wanted result: ${fixed}.`;
  if (isDeepStrictEqual(observed, form.now)) return undefined;
  return (
    `#${number} gives a different wrong result: got ${show(observed)}, \`now\` says ` +
    `${show(form.now)}, want ${show(form.want)}. Check the change, then update \`now\` in ${path}.`
  );
}
