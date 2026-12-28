export const NAMES = ['x', 'y', 't', 'u', 'i', 'j'] as const;

const FLOATS = ['x', 'y', 't', 'u'];
const INDEXES = ['i', 'j'];
const CALLBACKS = ['g', 'h'];
const DEPTH = 3;

type Kind = 'f32' | 'mutable' | 'i32' | 'callback' | 'reducer' | 'pending';

interface Scope {
  readonly names: Map<string, Kind>;
  readonly taken: Set<string>;
  readonly up: Scope | undefined;
}

export interface ShadowedProgram {
  readonly source: string;
  readonly args: number[][] | number[];
}

const inside = (up: Scope | undefined): Scope => ({
  names: new Map(),
  taken: new Set(),
  up,
});

const kindOf = (scope: Scope | undefined, name: string): Kind | undefined =>
  scope && (scope.names.get(name) ?? kindOf(scope.up, name));

function use(scope: Scope, name: string): string {
  for (let at: Scope | undefined = scope; at && !at.names.has(name); at = at.up) at.taken.add(name);
  return name;
}

const free = (scope: Scope, pool: readonly string[]): string[] =>
  pool.filter((n) => !scope.names.has(n) && !scope.taken.has(n));

class Writer {
  private state: number;
  private budget: number;
  private depth = 0;

  constructor(
    seed: number,
    private readonly kernel: boolean,
  ) {
    this.state = (seed * 7919 + 1) >>> 0;
    for (let i = 0; i < 5; i++) this.next();
    this.budget = 10 + this.below(14);
  }

  program(): ShadowedProgram {
    const module = inside(undefined);
    module.names.set('x', 'f32');
    const body = inside(module);
    const head = 'declare const x: uniform<f32>;\n';
    if (this.kernel) {
      const text = this.block(body, '  ', 5);
      return {
        source: `${head}export function k(a: array<f32>, out: array<f32>): void {\n${text}}\n`,
        args: [
          [1, 2],
          [3, 4],
        ],
      };
    }
    body.names.set('u', 'mutable');
    const text = this.block(body, '  ', 5);
    return {
      source:
        `${head}export function k(u: f32): f32 {\n  const xs: array<f32, 2> = [1., 2.];\n` +
        `${text}  return ${this.value(body)};\n}\n`,
      args: [2],
    };
  }

  private next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return (this.state >>> 8) / 0x1000000;
  }

  private below(n: number): number {
    return Math.floor(this.next() * n);
  }

  private chance(p: number): boolean {
    return this.next() < p;
  }

  private pick<T>(from: readonly T[]): T {
    return from[this.below(from.length)]!;
  }

  private visible(scope: Scope, ...kinds: Kind[]): string[] {
    return [...FLOATS, ...INDEXES, ...CALLBACKS].filter((n) =>
      kinds.includes(kindOf(scope, n) as Kind),
    );
  }

  private value(scope: Scope, depth = 0): string {
    const floats = this.visible(scope, 'f32', 'mutable');
    const indexes = this.visible(scope, 'i32');
    const roll = this.next();
    if (depth < 2 && roll < 0.45) {
      const left = this.value(scope, depth + 1);
      const op = this.pick(['+', '-', '*']);
      return `(${left} ${op} ${this.value(scope, depth + 1)})`;
    }
    if (roll < 0.55 && indexes.length) return `f32(${use(scope, this.pick(indexes))})`;
    if (floats.length && roll < 0.9) return use(scope, this.pick(floats));
    return `${String(this.below(9) + 1)}.`;
  }

  private block(scope: Scope, pad: string, size = 1 + this.below(4)): string {
    let out = '';
    for (let i = 0; i < size; i++) out += this.statement(scope, pad);
    return out;
  }

  private declare(scope: Scope, pad: string): string {
    const names = free(scope, FLOATS);
    if (!names.length) return this.assign(scope, pad);
    const name = this.pick(names);
    const fixed = this.chance(0.4);
    scope.names.set(name, 'pending');
    const value = this.value(scope);
    scope.names.set(name, fixed ? 'f32' : 'mutable');
    return `${pad}${fixed ? 'const' : 'let'} ${name} = ${value};\n`;
  }

  private assign(scope: Scope, pad: string): string {
    const targets = this.visible(scope, 'mutable');
    if (targets.length && this.chance(0.7)) {
      const name = use(scope, this.pick(targets));
      return `${pad}${name} ${this.pick(['=', '+=', '-='])} ${this.value(scope)};\n`;
    }
    if (this.kernel) return `${pad}out[0] += ${this.value(scope)};\n`;
    return free(scope, FLOATS).length ? this.declare(scope, pad) : `${pad}{ }\n`;
  }

  private statement(scope: Scope, pad: string): string {
    this.budget--;
    if (this.budget < 0) return this.assign(scope, pad);
    const roll = this.next();
    const more = `${pad}  `;
    if (roll < 0.25) return this.declare(scope, pad);
    if (roll < 0.4) return this.assign(scope, pad);
    if (roll < 0.5) return `${pad}{\n${this.block(inside(scope), more)}${pad}}\n`;
    if (roll < 0.58) return this.branch(scope, pad);
    if (roll < 0.72) return this.counted(scope, pad);
    if (roll < 0.8 && !this.kernel) return this.iterated(scope, pad);
    if (roll < 0.86) return this.switched(scope, pad);
    if (roll < 0.94) return this.named(scope, pad);
    return this.applied(scope, pad);
  }

  private branch(scope: Scope, pad: string): string {
    const left = this.value(scope);
    const test = `${left} > ${this.value(scope)}`;
    const then = this.block(inside(scope), `${pad}  `);
    const other = this.chance(0.4)
      ? ` else {\n${this.block(inside(scope), `${pad}  `)}${pad}}`
      : '';
    return `${pad}if (${test}) {\n${then}${pad}}${other}\n`;
  }

  private counted(scope: Scope, pad: string): string {
    const header = inside(scope);
    const name = this.pick(INDEXES);
    header.names.set(name, 'i32');
    let body = this.block(inside(header), `${pad}  `);
    if (this.chance(0.3)) {
      const jump = this.pick(['continue', 'break']);
      body = `${pad}  if (${name} == 1) {\n${pad}    ${jump};\n${pad}  }\n${body}`;
    }
    const end = String(2 + this.below(2));
    return `${pad}for (let ${name}: i32 = 0; ${name} < ${end}; ${name}++) {\n${body}${pad}}\n`;
  }

  private iterated(scope: Scope, pad: string): string {
    const name = this.pick(FLOATS.filter((n) => n !== 'x'));
    const body = inside(scope);
    body.names.set(name, 'f32');
    return `${pad}for (const ${name} of xs) {\n${this.block(body, `${pad}  `)}${pad}}\n`;
  }

  private switched(scope: Scope, pad: string): string {
    const indexes = this.visible(scope, 'i32');
    if (!indexes.length) return this.declare(scope, pad);
    const name = use(scope, this.pick(indexes));
    const clauses = inside(scope);
    const arm = (label: string): string =>
      `${pad}  ${label}: {\n${this.block(inside(clauses), `${pad}    `)}${pad}    break;\n${pad}  }\n`;
    return `${pad}switch (${name}) {\n${arm('case 0')}${arm('default')}${pad}}\n`;
  }

  private arrow(scope: Scope, pad: string, returns: boolean): string {
    const own = inside(scope);
    const floats = [...FLOATS].sort(() => this.next() - 0.5);
    const params: [string, Kind][] = floats
      .slice(0, returns ? 2 : 1)
      .map((n) => [n, n !== 'x' && !this.kernel && this.chance(0.3) ? 'mutable' : 'f32']);
    if (this.chance(0.6)) params.push([this.pick(INDEXES), 'i32']);
    for (const [name, kind] of params) own.names.set(name, kind);
    this.depth++;
    let body = this.block(own, `${pad}  `);
    if (returns) body += `${pad}  return ${this.value(own)};\n`;
    this.depth--;
    const list = params.map(([n, k]) => `${n}: ${k === 'i32' ? 'i32' : 'f32'}`).join(', ');
    return `(${list}): ${returns ? 'f32' : 'void'} => {\n${body}${pad}}`;
  }

  private named(scope: Scope, pad: string): string {
    const name = free(scope, CALLBACKS)[0];
    if (this.depth >= DEPTH || name === undefined) return this.applied(scope, pad);
    const returns = this.chance(0.4);
    scope.names.set(name, 'pending');
    const arrow = this.arrow(scope, pad, returns);
    scope.names.set(name, returns ? 'reducer' : 'callback');
    return `${pad}const ${name} = ${arrow};\n`;
  }

  private applied(scope: Scope, pad: string): string {
    const declared = this.visible(scope, 'callback', 'reducer');
    const inline = !declared.length || this.chance(0.3);
    if (inline && this.depth >= DEPTH) return this.assign(scope, pad);
    const name = inline ? '' : use(scope, this.pick(declared));
    const returns = inline ? this.chance(0.4) : kindOf(scope, name) === 'reducer';
    const fn = inline ? this.arrow(scope, pad, returns) : name;
    const array = this.kernel ? this.pick(['a', 'out']) : 'xs';
    if (!returns) return `${pad}${array}.forEach(${fn});\n`;
    const call = `${array}.reduce(${fn}, ${this.pick(['0.', '2.'])})`;
    const targets = this.visible(scope, 'mutable');
    if (targets.length) return `${pad}${use(scope, this.pick(targets))} += ${call};\n`;
    return this.kernel ? `${pad}out[0] += ${call};\n` : this.declare(scope, pad);
  }
}

export const shadowedProgram = (seed: number, kernel: boolean): ShadowedProgram =>
  new Writer(seed, kernel).program();
