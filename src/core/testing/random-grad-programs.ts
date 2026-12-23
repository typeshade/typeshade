type Pick = <T>(from: readonly T[]) => T;

function randomOf(seed: number): { readonly below: (n: number) => number; readonly pick: Pick } {
  let state = (seed * 2654435761 + 12345) >>> 0;
  const next = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  const below = (n: number): number => Math.floor(next() * n);
  return { below, pick: (from) => from[below(from.length)]! };
}

const NUMBERS = ['0.5', '0.75', '1.25', '1.5', '2.'];

interface Scope {
  readonly numbers: string[];
  readonly written: string[];
  readonly objects: string[];
  readonly arrays: string[];
  readonly calls: ((argument: string) => string)[];
}

const inner = (scope: Scope): Scope => ({
  numbers: [...scope.numbers],
  written: [],
  objects: [...scope.objects],
  arrays: [...scope.arrays],
  calls: [...scope.calls],
});

class Programs {
  private readonly below: (n: number) => number;
  private readonly pick: Pick;
  private count = 0;

  constructor(seed: number) {
    const { below, pick } = randomOf(seed);
    this.below = below;
    this.pick = pick;
  }

  program(): string {
    const scope: Scope = {
      numbers: ['x', 'x', 'k'],
      written: [],
      objects: ['s'],
      arrays: [],
      calls: [],
    };
    const helpers = this.helpers();
    const body = Array.from({ length: this.below(4) }, () => this.statement(scope, 2));
    const last = this.below(3) === 0 ? this.fresh('v') : undefined;
    if (last !== undefined) body.push(this.loop(scope, last, 2));
    const result = last === undefined ? this.value(scope, 2) : `${last} * ${this.value(scope, 0)}`;
    return `"use typeshade";
interface R { a: f32; b: f32 }
let g: f32 = 0.5;
let n: f32 = 0.;
${helpers.join('\n')}
export function f(x: f32, k: f32): f32 {
  const s: R = { a: 1.25, b: 0.75 };
  ${body.join('\n  ')}
  return ${result};
}
`;
  }

  private fresh(base: string): string {
    return `${base}${this.count++}`;
  }

  private plain(names: readonly string[], depth: number): string {
    const leaf = (): string => (this.below(5) === 0 ? this.pick(NUMBERS) : this.pick(names));
    if (depth === 0) return leaf();
    const a = this.plain(names, depth - 1);
    const b = this.plain(names, depth - 1);
    return this.pick([
      `(${a} * ${b})`,
      `(${a} + ${b})`,
      `(${a} - 0.5 * ${b})`,
      `sin(${a})`,
      `(${a} / (3. + cos(${b})))`,
      leaf(),
    ]);
  }

  private step(place: string): string {
    const by = this.pick(NUMBERS);
    return this.pick([
      `${place} = ${place} + ${by};`,
      `${place} = sin(${place}) + ${by};`,
      `${place} *= ${by};`,
    ]);
  }

  private helpers(): string[] {
    const of = (...names: string[]): string => this.plain(names, 2);
    return [
      `function two(a: f32, b: f32): f32 { const t = ${of('a', 'b')}; return t * ${of('t', 'a')}; }`,
      `function make(a: f32, b: f32): R { return { a: ${of('a', 'b')}, b: ${of('b')} }; }`,
      `function read(q: R): f32 { return ${of('q.a', 'q.b')}; }`,
      `function remade(q: R): R { return { a: ${of('q.a', 'q.b')}, b: q.b }; }`,
      `function maybe(a: f32): f32 | undefined { if (a > 1000.) { return undefined; } return ${of('a')}; }`,
      `function pair(a: f32, b: f32): array<f32, 2> { return [${of('a', 'b')}, ${of('b')}]; }`,
      `function first(q: array<f32, 2>): f32 { return ${of('q[0]', 'q[0]', 'q[1]')}; }`,
      `function put(q: R, v: f32): bool { q.a = ${of('q.b', 'v')}; return v < 1000.; }`,
      `function hold(v: f32): bool { g = ${of('g', 'v')}; return v < 1000.; }`,
      `function held(v: f32): f32 { return ${of('g', 'v')}; }`,
      `function tick(): f32 { ${this.step('g')} return g; }`,
      `function more(): bool { ${this.step('g')} return sin(g) > 0.; }`,
      `function draws(q: R): bool { ${this.step('q.a')} return sin(q.a) > 0.; }`,
      `function turn(): f32 { n = n + 1.; return n; }`,
      `function ticked(v: f32): f32 { ${this.step('g')} return v * g; }`,
      `function draw(q: R): f32 { ${this.step('q.a')} return q.a; }`,
      `function drawn(q: R, v: f32): f32 { ${this.step('q.a')} return v * q.a + sin(v) * q.b; }`,
      `function nested(q: R, v: f32): f32 { const a = ${this.pick(['draw(q)', 'tick()'])}; return ${this.pick(['drawn(q, v)', 'ticked(v)', 'v'])} * a * g; }`,
      `function turned(v: vec2, b: f32): vec2 { return v * ${of('b')} + vec2(${of('v.x', 'b')}, v.y); }`,
      `function scaled(a: f32): f32 { const d = f64(1.5) * 2.; return a * f32(d); }`,
      `function widened(a: f32): f32 { return f32(f64(a) * 2.); }`,
      `function turns(q: R, v: f32): f32 { let y = v; for (let i = 0; i < 3; i++) { y = 0.5 * y * ${this.pick(['draw(q)', 'tick()', 'q.a'])}; } return y; }`,
    ];
  }

  private value(scope: Scope, depth: number): string {
    const plain = (): string => this.plain(scope.numbers, 1);
    if (depth === 0) return plain();
    const v = this.value(scope, depth - 1);
    const s = this.pick(scope.objects);
    const simple = [
      plain(),
      `two(${v}, ${plain()})`,
      `tick() * ${v}`,
      `ticked(${v})`,
      `draw(s) * ${v}`,
      `drawn(s, ${v})`,
      `nested(s, ${v})`,
      `turns(s, ${v})`,
      `scaled(${v})`,
      `held(${v})`,
      `turned(vec2(${plain()}, ${plain()}), ${v}).x`,
      `(k > 0. ? ${v} : ${plain()})`,
    ];
    const throughPlaces = [
      `make(${v}, ${plain()}).${this.pick(['a', 'b'])}`,
      `read({ a: ${v}, b: ${plain()} })`,
      `read(${s})`,
      `read(remade(${s}))`,
      `${s}.${this.pick(['a', 'b'])}`,
      `(maybe(${v}) ?? ${plain()})`,
      `pair(${v}, ${plain()})[${this.pick(['0', '1'])}]`,
      `first([${v}, ${plain()}])`,
      `widened(${v})`,
      ...scope.arrays.map((name) => `first(${name})`),
      ...scope.calls.map((made) => made(v)),
    ];
    return this.pick(this.below(4) === 0 ? throughPlaces : simple);
  }

  private statement(scope: Scope, depth: number): string {
    const name = this.fresh('v');
    const v = this.value(scope, 1);
    const kinds = [
      () => {
        scope.numbers.push(name);
        return `const ${name} = ${v};`;
      },
      () => {
        scope.numbers.push(name);
        scope.written.push(name);
        return `let ${name}: f32 = ${v};`;
      },
      () => (scope.written.length > 0 ? `${this.pick(scope.written)} = ${v};` : 'tick();'),
      () => this.pick(['draw(s);', 'tick();', 's.b = s.b * k;']),
      () => {
        scope.objects.push(name);
        return `const ${name}: R = make(${v}, k);`;
      },
      () => {
        scope.arrays.push(name);
        return `const ${name}: array<f32, 2> = pair(k, ${v});`;
      },
      () => {
        scope.numbers.push(`${name}n`);
        const kept = this.pick([`put(s, ${v})`, `hold(${v})`, 'hold(k)']);
        return `const ${name} = ${kept}; const ${name}n = ${name} ? ${v} : k;`;
      },
      () => {
        scope.numbers.push(name);
        scope.calls.push((argument) => `${name}up(${argument})`);
        const start = this.pick(['k', 'x']);
        return `let ${name}: f32 = ${start}; const ${name}up = (y: f32): f32 => { ${name} = ${name} + y; return ${name}; };`;
      },
      () => {
        if (depth < 2) return 'tick();';
        scope.calls.push((argument) => `${name}of.m(${argument})`);
        return `let ${name}: f32 = ${this.pick(['k', 'x'])}; const ${name}of = { m(y: f32): f32 { return y * ${name}; } }; ${name} = ${name} * 2.;`;
      },
      () => (depth > 0 ? this.loop(scope, name, depth) : 'tick();'),
      () => (depth > 0 ? this.branch(scope, name, depth) : 'draw(s);'),
    ];
    return this.pick([...kinds.slice(0, 4), ...kinds])();
  }

  private loop(scope: Scope, name: string, depth: number): string {
    const own = inner(scope);
    const turn = `${name}i`;
    const beside = `${name}w`;
    own.numbers.push(name, beside);
    const body = this.statement(own, depth - 1);
    const next = `${name} = 0.5 * ${name} + ${this.value(own, 1)};`;
    const exit = (): string =>
      this.pick([
        '',
        ` if (${turn} > ${this.below(3)}) { break; }`,
        ` if (${turn} == 2) { continue; }`,
        ` if (more()) { break; }`,
        ` if (${turn} > 2) { return ${name} * ${beside}; }`,
      ]);
    const update = this.pick([
      `${beside} = ${beside} * 1.5`,
      `${name} = ${name} * x`,
      `g += 0.5`,
      `s.b *= 0.9`,
      `${beside} += tick()`,
      `${turn} += 1`,
    ]);
    const work = `${turn}++;${exit()} ${body} ${next}${exit()}`;
    const text = this.pick([
      `for (let ${turn} = 0; ${turn} < 4; ${update}) { ${work} }`,
      `for (let ${turn} = 0; ${turn} < 4; ${update}) { ${work} }`,
      `for (let ${turn} = 0; ${turn} < 4; ${update}) { ${work} }`,
      `let ${turn} = 0; ${depth === 2 ? 'n = 0.; while (turn() < 5.)' : `while (${turn} < 4)`} { ${work} }`,
      `let ${turn} = 0; while (${turn} < 4) { ${work} } ${beside} = ${beside} * f32(${turn});`,
      `for (let ${turn} = 0; ${turn} < 3; ${turn}++) { ${body} ${next}${exit()} }`,
      `let ${turn} = 0; for (let ${turn}t = 2.5 + 0.1 * sin(x); ${turn}t > 0.; ${turn}t = sqrt(${turn}t)) { ${turn}++; ${turn}t = ${turn}t - 1.; if (${turn}t < 0.) { break; } ${body} ${name} = ${name} * ${turn}t + ${this.value(own, 1)}; }`,
    ]);
    scope.numbers.push(name, beside);
    scope.written.push(name);
    return `let ${name}: f32 = k; let ${beside}: f32 = 1.; ${text} ${name} = ${name} * ${beside} + 0.1 * g * s.b;`;
  }

  private branch(scope: Scope, name: string, depth: number): string {
    const own = inner(scope);
    const body = this.statement(own, depth - 1);
    const tests = ['k > 0.', 'x > 1.', 'tick() < 1000.', 'more()', 'more()', 'draws(s)'];
    const other = this.pick([
      '',
      '',
      ` else if (${this.pick(tests)}) { ${name} = ${this.value(inner(scope), 1)}; }`,
    ]);
    const test = this.pick(tests);
    const text = `let ${name}: f32 = x; if (${test}) { ${body} ${name} = ${this.value(own, 1)}; }${other} else { ${name} = ${this.value(inner(scope), 1)}; }`;
    scope.numbers.push(name);
    scope.written.push(name);
    return text;
  }
}

export const randomGradProgram = (seed: number): string => new Programs(seed).program();
