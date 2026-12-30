import type { LeafValue } from '../../core/results/leaves.js';
import { ABSENT, MEMBER } from '../../core/results/leaves.js';
import { isResource } from '../../core/results/trial.js';
import { typeName } from '../../core/debug/type-names.js';
import type { ShaderType } from '../../core/ir/index.js';
import { rankedMembers, rankedTags, type Choice, type Shapes } from '../../core/results/shape.js';

const ARRAY_SHOWN = 4;

export type Leaves = ReadonlyMap<string, unknown>;

export function showNumber(v: LeafValue, digits: number): string {
  if (v === undefined) return 'nothing';
  if (typeof v === 'boolean') return String(v);
  if (Number.isNaN(v)) return 'NaN';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  if (Object.is(v, -0)) return '-0';
  return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(digits)));
}

export function renderValue(
  leaves: Leaves,
  type: ShaderType,
  label: string,
  shapes: Shapes,
  digits: number,
): string {
  const starts = new Set<string>();
  for (const key of leaves.keys()) {
    for (let at = key.indexOf(']'); at >= 0; at = key.indexOf(']', at + 1))
      starts.add(key.slice(0, at + 1));
  }
  const number = (at: string): string => {
    const v = leaves.get(at);
    return isResource(v) ? v.name : showNumber(v as LeafValue, digits);
  };
  const list = (at: string, n: number): string =>
    Array.from({ length: n }, (_, i) => number(`${at}[${String(i)}]`)).join(', ');
  const fields = (at: string, parts: readonly (readonly [string, ShaderType])[]): string =>
    `{ ${parts.map(([name, t]) => `${name}: ${render(t, `${at}.${name}`)}`).join(', ')} }`;
  const counted = (at: string): number => {
    let n = 0;
    while (starts.has(`${at}[${String(n)}]`)) n++;
    return n;
  };
  const chosen = (at: string, choice: Choice): string | undefined => {
    const absent = leaves.get(`${at}${ABSENT}`);
    if (absent !== undefined) return absent === true ? 'null' : 'undefined';
    if (choice.kind === 'optional') return render(choice.inner, at);
    const rank = leaves.get(`${at}${MEMBER}`) as number | undefined;
    if (rank === undefined) return undefined;
    if (choice.kind === 'tagged') {
      const form = choice.forms.get(rankedTags(choice, shapes)[rank]!)!;
      return `${form.name} ${fields(
        at,
        form.fields.map(([written, , t]) => [written, t]),
      )}`;
    }
    const member = choice.members[rankedMembers(choice.members, shapes)[rank]!]!;
    const prefix = member.kind === 'struct' ? `${typeName(member)} ` : '';
    return `${prefix}${render(member, at)}`;
  };
  const render = (t: ShaderType, at: string): string => {
    switch (t.kind) {
      case 'vec':
      case 'vec64':
        return `vec${String(t.n)}(${list(at, t.n)})`;
      case 'mat':
        return `mat${String(t.cols)}x${String(t.rows)}(${list(at, t.cols * t.rows)})`;
      case 'struct': {
        const choice = shapes.choiceOf(t);
        const said = choice === undefined ? undefined : chosen(at, choice);
        if (said !== undefined) return said;
        const declared = shapes.structs.get(t.name)?.fields ?? [];
        if (choice !== undefined)
          return `{ ${declared.map((f, i) => `${f.name}: ${render(f.type, `${at}.#${String(i)}`)}`).join(', ')} }`;
        return fields(
          at,
          declared.map((f) => [f.name, f.type]),
        );
      }
      case 'array':
      case 'collection': {
        const n = counted(at);
        const element = (i: number): string => {
          const entry = `${at}[${String(i)}]`;
          if (t.kind === 'array') return render(t.elem, entry);
          if (t.value === undefined) return number(entry);
          return `${number(`${entry}.key`)} => ${render(t.value, `${entry}.value`)}`;
        };
        const shown = Array.from({ length: Math.min(n, ARRAY_SHOWN) }, (_, i) => element(i));
        const rest = n > ARRAY_SHOWN ? `, ... ${String(n)} in all` : '';
        const head = t.kind === 'collection' ? `${typeName(t)} ` : '';
        return `${head}[${shown.join(', ')}${rest}]`;
      }
      default:
        return number(at);
    }
  };
  return render(type, label);
}

type Tree = Map<string, Tree> & { value?: unknown };

export function renderLabels(leaves: Leaves, label: string, digits: number): string {
  const root: Tree = new Map();
  for (const [key, value] of leaves) {
    let at = root;
    for (const [part] of key.slice(label.length).matchAll(/\[\d+\]|#\w+|\.[^.[#]+/g)) {
      let next = at.get(part);
      if (next === undefined) at.set(part, (next = new Map()));
      at = next;
    }
    at.value = value;
  }
  const render = (at: Tree): string => {
    const absent = at.get(ABSENT)?.value;
    if (absent !== undefined) return absent === true ? 'null' : 'undefined';
    const parts = [...at].filter(([part]) => part !== MEMBER);
    if (parts.length === 0) return showNumber(at.value as LeafValue, digits);
    if (!parts[0]![0].startsWith('['))
      return `{ ${parts.map(([part, t]) => `${part.slice(1)}: ${render(t)}`).join(', ')} }`;
    const shown = parts.slice(0, ARRAY_SHOWN).map(([, t]) => render(t));
    const rest = parts.length > ARRAY_SHOWN ? `, ... ${String(parts.length)} in all` : '';
    return `[${shown.join(', ')}${rest}]`;
  };
  return render(root);
}
