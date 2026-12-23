import { FOREIGN_NAMES, foreignNameRemedy } from '../compiler/ts/foreign-names.js';
import { SHADE_DTS } from '../language-service/ambient.js';
import {
  ATTRIBUTE_DOCS,
  BUILTIN_DOCS,
  CONSTANT_DOCS,
  FUNCTION_DOCS,
  MATH_MEMBER_DOCS,
  TYPE_DOCS,
} from '../language-service/docs.js';
import { plural } from './format.js';

interface Category {
  readonly title: string;
  readonly docs: Readonly<Record<string, string>>;
  readonly spell: (name: string) => string;
  readonly declarations?: ReadonlyMap<string, readonly string[]>;
}

const OVERLOAD_LIMIT = 16;

export class Vocabulary {
  private readonly categories: readonly Category[];

  constructor() {
    const declared = readDeclarations(SHADE_DTS);
    this.categories = [
      { title: 'Types', docs: TYPE_DOCS, spell: (n) => n },
      { title: 'Attributes', docs: ATTRIBUTE_DOCS, spell: (n) => `@${n}` },
      { title: 'Builtin ids', docs: BUILTIN_DOCS, spell: (n) => `builtin<"${n}">` },
      {
        title: 'Functions',
        docs: FUNCTION_DOCS,
        spell: (n) => `${n}()`,
        declarations: declared.functions,
      },
      {
        title: 'Constants',
        docs: CONSTANT_DOCS,
        spell: (n) => n,
        declarations: declared.constants,
      },
      {
        title: 'Math members',
        docs: MATH_MEMBER_DOCS,
        spell: (n) => `Math.${n}`,
        declarations: declared.math,
      },
    ];
  }

  index(): string {
    const out = [
      'The TypeShade vocabulary. Pass any of these names to `docs` for its documentation and ' +
        'signatures.',
    ];
    for (const c of this.categories) {
      const names = Object.keys(c.docs);
      out.push('', `${c.title} (${names.length}):`, names.map(c.spell).join(' '));
    }
    return out.join('\n');
  }

  has(raw: string): boolean {
    const { name, mathOnly } = normalize(raw);
    return this.categories.some(
      (c) => (!mathOnly || c.docs === MATH_MEMBER_DOCS) && Object.hasOwn(c.docs, name),
    );
  }

  lookup(raw: string): string {
    const { name, mathOnly } = normalize(raw);
    const hits: string[] = [];
    for (const c of this.categories) {
      if (mathOnly && c.docs !== MATH_MEMBER_DOCS) continue;
      if (!Object.hasOwn(c.docs, name)) continue;
      const lines = [`${c.spell(name)}: ${c.title.toLowerCase().replace(/s$/, '')}`, c.docs[name]];
      const declarations = c.declarations?.get(name) ?? [];
      if (declarations.length > 0) {
        lines.push('', '```ts', ...declarations.slice(0, OVERLOAD_LIMIT));
        if (declarations.length > OVERLOAD_LIMIT) {
          lines.push(`// ...and ${plural(declarations.length - OVERLOAD_LIMIT, 'more overload')}`);
        }
        lines.push('```');
      }
      hits.push(lines.join('\n'));
    }
    if (hits.length > 0) return hits.join('\n\n');

    const remedy = mathOnly ? undefined : foreignNameRemedy(name);
    if (remedy !== undefined) {
      const target = FOREIGN_NAMES[name]!.name;
      return target === undefined ? remedy : `${remedy}\n\n${this.lookup(target)}`;
    }

    const near = this.nearest(name);
    return [
      `${JSON.stringify(raw)} is not a TypeShade type, attribute, builtin id, function or constant.`,
      near.length > 0 ? `Nearest names: ${near.join(', ')}.` : '',
      'Call `docs` with no name for the whole vocabulary.',
    ]
      .filter((line) => line !== '')
      .join('\n');
  }

  private nearest(name: string): string[] {
    const wanted = name.toLowerCase();
    const scored: { spelled: string; score: number }[] = [];
    for (const c of this.categories) {
      for (const candidate of Object.keys(c.docs)) {
        const lower = candidate.toLowerCase();
        let score: number | undefined;
        if (lower === wanted) score = 0;
        else if (
          Math.min(wanted.length, lower.length) >= 3 &&
          (lower.includes(wanted) || wanted.includes(lower))
        ) {
          score = 1 + Math.abs(lower.length - wanted.length) / 100;
        } else {
          const distance = editDistance(lower, wanted);
          if (distance <= (wanted.length > 4 ? 2 : 1)) score = 1 + distance;
        }
        if (score !== undefined) scored.push({ spelled: c.spell(candidate), score });
      }
    }
    scored.sort((a, b) => a.score - b.score || (a.spelled < b.spelled ? -1 : 1));
    return [...new Set(scored.map((s) => s.spelled))].slice(0, 8);
  }
}

function normalize(raw: string): { name: string; mathOnly: boolean } {
  let name = raw.trim().replace(/\(\s*\)$/, '');
  name = name.replace(/^@/, '').replace(/^["'`](.*)["'`]$/, '$1');
  const builtin = /^builtin(?:<\s*["'](.*)["']\s*>|\(\s*["'](.*)["']\s*\))$/.exec(name);
  if (builtin) name = builtin[1] ?? builtin[2]!;
  if (name.startsWith('Math.')) return { name: name.slice('Math.'.length), mathOnly: true };
  return { name, mathOnly: false };
}

export interface Declarations {
  readonly functions: ReadonlyMap<string, readonly string[]>;
  readonly constants: ReadonlyMap<string, readonly string[]>;
  readonly math: ReadonlyMap<string, readonly string[]>;
}

export function readDeclarations(dts: string): Declarations {
  const functions = new Map<string, string[]>();
  const constants = new Map<string, string[]>();
  const math = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, name: string, text: string): void => {
    const oneLine = text.trim().replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/,? \)/g, ')');
    map.set(name, [...(map.get(name) ?? []), oneLine]);
  };
  const code = dts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const statement of code.split(/\n(?=[a-z])/)) {
    const [, kind, name] = /^declare (function|const|var) (\w+)/.exec(statement) ?? [];
    if (kind === 'function') add(functions, name!, statement);
    else if (kind !== undefined) add(constants, name!, statement.replace(kind, 'const'));
    else if (statement.startsWith('interface MathObject {')) {
      const body = statement.slice(statement.indexOf('{') + 1, statement.lastIndexOf('}'));
      for (const member of body.split(/\n(?= {2}[a-zA-Z])/)) {
        const [, method] = /^\s*(?:readonly )?(\w+)/.exec(member) ?? [];
        if (method !== undefined) add(math, method, `Math.${member.trim()}`);
      }
    }
  }
  return { functions, constants, math };
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}
