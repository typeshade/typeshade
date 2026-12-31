import type { MemberKind } from './members.js';
import type { HolderKind } from './places.js';

export interface UseSite {
  readonly member: MemberKind;
  readonly holder: HolderKind;
  readonly type: string;
  readonly made: string;
  readonly binding: string;
  readonly holderType: string;
  readonly path: string;
}

export interface UseForm {
  readonly decls?: string;
  readonly body: string;
}

export interface UseKind {
  readonly name: string;
  readonly writes?: true;
  readonly rare?: true;
  readonly form: (site: UseSite, id: string) => UseForm | undefined;
}

const value = ({ member }: UseSite, of: string): string => `f32(${member.read(of)})`;

const body = (name: string, text: (site: UseSite) => string): UseKind => ({
  name,
  form: (site) => ({ body: text(site) }),
});

const listUse = (name: string, text: (site: UseSite, list: string) => string): UseKind => ({
  name,
  form: (site) =>
    site.holder.list === undefined
      ? undefined
      : { body: text(site, `${site.binding}${site.holder.list}`) },
});

const called = (
  name: string,
  decls: (site: UseSite, id: string) => string,
  call: (site: UseSite, id: string) => string = ({ path }, id) => `return fn${id}(${path});`,
): UseKind => ({
  name,
  form: (site, id) => ({ decls: decls(site, id), body: call(site, id) }),
});

const rare = (use: UseKind): UseKind => ({ ...use, rare: true });

export const USES: readonly UseKind[] = [
  body('reads a member', (s) => `return ${value(s, s.path)};`),
  called(
    'passes it to a function',
    (s, id) => `function fn${id}(a: ${s.type}): f32 { return ${value(s, 'a')}; }`,
  ),
  called(
    'passes it to a function with a default',
    (s, id) =>
      `function fn${id}(q: f32, a: ${s.type} = ${s.path.replace(/\[i\]/g, '[0]')}): f32 { return q + ${value(s, 'a')}; }`,
    (_, id) => `return fn${id}(1.);`,
  ),
  rare(
    called(
      'passes it to a rest parameter',
      (s, id) =>
        `function fn${id}(...a: ${s.type.includes('|') ? `(${s.type})` : s.type}[]): f32 { return ${value(s, 'a[0]')}; }`,
      (s, id) => `return fn${id}(${s.path}, ${s.path});`,
    ),
  ),
  called(
    'passes it to a generic function',
    (_, id) => `function fn${id}<T>(a: T): T { return a; }`,
    (s, id) => `return ${value(s, `fn${id}(${s.path})`)};`,
  ),
  called(
    'passes it to a function with a constraint',
    (s, id) => `function fn${id}<T extends ${s.type}>(a: T): f32 { return ${value(s, 'a')}; }`,
  ),
  called(
    'passes it with a written type argument',
    (_, id) => `function fn${id}<T>(a: T): T { return a; }`,
    (s, id) => `return ${value(s, `fn${id}<${s.type}>(${s.path})`)};`,
  ),
  rare({
    name: 'passes it where its base is expected',
    form: (s, id) =>
      s.member.parent === undefined
        ? undefined
        : {
            decls: `function fn${id}(a: ${s.member.parent}): f32 { return a.n; }`,
            body: `return fn${id}(${s.path});`,
          },
  }),
  rare({
    name: 'passes it where an interface is expected',
    form: (s, id) =>
      s.member.read('') !== '.n'
        ? undefined
        : {
            decls: `interface I${id} { readonly n: f32; } function fn${id}(a: I${id}): f32 { return a.n; }`,
            body: `return fn${id}(${s.path});`,
          },
  }),
  called(
    'passes what holds it',
    (s, id) =>
      `function fn${id}(h: ${s.holderType}, i: i32): f32 { return ${value(s, `h${s.holder.path}`)}; }`,
    (s, id) => `return fn${id}(${s.binding}, i);`,
  ),
  body('binds it to a const', (s) => `const a = ${s.path}; return ${value(s, 'a')};`),
  body(
    'binds it to a typed const',
    (s) => `const a: ${s.type} = ${s.path}; return ${value(s, 'a')};`,
  ),
  body('binds it to a typed let', (s) => `let a: ${s.type} = ${s.path}; return ${value(s, 'a')};`),
  body(
    'assigns it to a local',
    (s) => `let a: ${s.type} = ${s.made}; a = ${s.path}; return ${value(s, 'a')};`,
  ),
  body(
    'binds what holds it',
    (s) => `const h: ${s.holderType} = ${s.binding}; return ${value(s, `h${s.holder.path}`)};`,
  ),
  called(
    'returns it as its type',
    (s, id) => `function fn${id}(i: i32): ${s.type} { return ${s.path}; }`,
    (s, id) => `return ${value(s, `fn${id}(i)`)};`,
  ),
  called(
    'returns it with no written type',
    (s, id) => `function fn${id}(i: i32) { return ${s.path}; }`,
    (s, id) => `return ${value(s, `fn${id}(i)`)};`,
  ),
  body(
    'chooses it with ?:',
    (s) => `const a = i > 0 ? ${s.path} : ${s.made}; return ${value(s, 'a')};`,
  ),
  body(
    'chooses it for a typed const',
    (s) => `const a: ${s.type} = i > 0 ? ${s.made} : ${s.path}; return ${value(s, 'a')};`,
  ),
  body(
    'puts it in an array literal',
    (s) => `const a = [${s.path}, ${s.path}]; return ${value(s, 'a[1]')};`,
  ),
  body(
    'puts it in a typed array',
    (s) => `const a: array<${s.type}, 2> = [${s.path}, ${s.made}]; return ${value(s, 'a[1]')};`,
  ),
  body(
    'puts it in an array constructor',
    (s) => `const a = array<${s.type}, 2>(${s.path}, ${s.path}); return ${value(s, 'a[1]')};`,
  ),
  rare(
    body(
      'puts it in an object literal',
      (s) => `const o = { a: ${s.path} }; return ${value(s, 'o.a')};`,
    ),
  ),
  called(
    'puts it in an object of a type',
    (s, id) => `interface O${id} { a: ${s.type}; }`,
    (s, id) => `const o: O${id} = { a: ${s.path} }; return ${value(s, 'o.a')};`,
  ),
  called(
    'passes it to a constructor',
    (s, id) => `class K${id} { constructor(public a: ${s.type}) {} }`,
    (s, id) => `const o = new K${id}(${s.path}); return ${value(s, 'o.a')};`,
  ),
  called(
    'passes it to a method',
    (s, id) => `class K${id} { z: f32 = 1.; f(a: ${s.type}): f32 { return ${value(s, 'a')}; } }`,
    (s, id) => `const o = new K${id}(); return o.f(${s.path});`,
  ),
  body('reads it in a closure', (s) => `const f = (): f32 => ${value(s, s.path)}; return f();`),
  body(
    'passes it to a closure',
    (s) => `const f = (a: ${s.type}): f32 => ${value(s, 'a')}; return f(${s.path});`,
  ),
  body(
    'returns it from a closure',
    (s) => `const f = (): ${s.type} => ${s.path}; return ${value(s, 'f()')};`,
  ),
  body('writes it with as', (s) => `const a = ${s.path} as ${s.type}; return ${value(s, 'a')};`),
  body(
    'writes it with satisfies',
    (s) => `const a = ${s.path} satisfies ${s.type}; return ${value(s, 'a')};`,
  ),
  body('writes it with !', (s) => `return ${value(s, `${s.path}!`)};`),
  body(
    'writes it as an optional',
    (s) =>
      `const a: ${s.type} | undefined = ${s.path}; return a === undefined ? 0. : ${value(s, 'a')};`,
  ),
  rare(
    body(
      'names its type with typeof',
      (s) =>
        `const a: typeof ${s.binding} = ${s.binding}; return ${value(s, `a${s.holder.path}`)};`,
    ),
  ),
  {
    name: 'takes a member by a pattern',
    form: (s) =>
      s.member.read('') === '.n' ? { body: `const { n } = ${s.path}; return f32(n);` } : undefined,
  },
  {
    name: 'spreads it',
    form: (s) =>
      s.member.read('') === '.n'
        ? { body: `const a = { ...${s.path} }; return f32(a.n);` }
        : undefined,
  },
  {
    name: 'takes a member by a parameter pattern',
    form: (s, id) =>
      s.member.read('') === '.n'
        ? {
            decls: `function fn${id}({ n }: ${s.type}): f32 { return f32(n); }`,
            body: `return fn${id}(${s.path});`,
          }
        : undefined,
  },
  rare({
    name: 'tests it with instanceof',
    form: (s) =>
      new RegExp(`class ${s.type}\\b`).test(s.member.decls)
        ? { body: `return ${s.path} instanceof ${s.type} ? 1. : 0.;` }
        : undefined,
  }),
  rare(
    called(
      'reads a member of a type parameter',
      (s, id) => `function fn${id}<T>(a: T): f32 { return ${value(s, 'a')}; }`,
    ),
  ),
  listUse(
    'walks its list',
    (s, list) => `let t = 0.; for (const a of ${list}) { t += ${value(s, 'a')}; } return t;`,
  ),
  listUse('maps its list', (s, list) => `return ${list}.map((a) => ${value(s, 'a')})[0];`),
  listUse(
    'maps its list with a typed parameter',
    (s, list) => `return ${list}.map((a: ${s.type}): f32 => ${value(s, 'a')})[0];`,
  ),
  listUse(
    'reduces its list',
    (s, list) => `return ${list}.reduce((t: f32, a: ${s.type}) => t + ${value(s, 'a')}, 0.);`,
  ),
  listUse(
    'asks some of its list',
    (s, list) => `return ${list}.some((a) => ${value(s, 'a')} > 0.) ? 1. : 0.;`,
  ),
  rare(
    listUse(
      'takes its list by a pattern',
      (s, list) => `const [a] = ${list}; return ${value(s, 'a')};`,
    ),
  ),
  rare(
    listUse('spreads its list', (s, list) => `const a = [...${list}]; return ${value(s, 'a[0]')};`),
  ),
  listUse('reads the length of its list', (_, list) => `return f32(${list}.length);`),
  ...[0, 1].map((at): UseKind => ({
    name: `writes a member (${at + 1})`,
    writes: true,
    form: (s) => {
      const write = s.member.writes?.(s.path)[at];
      return write === undefined ? undefined : { body: `${write} return 1.;` };
    },
  })),
  {
    name: 'writes it whole',
    writes: true,
    form: (s) => ({ body: `${s.path} = ${s.made}; return 1.;` }),
  },
  {
    name: 'writes it through a parameter',
    writes: true,
    form: (s, id) => {
      const write = s.member.writes?.('a')[0];
      return write === undefined
        ? undefined
        : {
            decls: `function fn${id}(a: ${s.type}): f32 { ${write} return 1.; }`,
            body: `return fn${id}(${s.path});`,
          };
    },
  },
  {
    name: 'writes a member of a copy',
    writes: true,
    form: (s) => {
      const write = s.member.writes?.('a')[0];
      return write === undefined
        ? undefined
        : { body: `let a = ${s.path}; ${write} return ${value(s, 'a')};` };
    },
  },
];

export const KNOWN_USES: readonly UseKind[] = [
  body(
    'reads it before a local of its name',
    (s) => `const r = ${value(s, s.path)}; const ${s.binding} = 1.; return r + ${s.binding};`,
  ),
  body(
    'fills an array with it',
    (s) => `const a = new Array<${s.type}>(2).fill(${s.path}); return ${value(s, 'a[1]')};`,
  ),
  called(
    'passes an optional of it to a function value',
    (s, id) =>
      `function gn${id}(q: f32, a: ${s.type} = ${s.made}): f32 { return q + ${value(s, 'a')}; } function on${id}(a: ${s.type}, i: i32): ${s.type} | undefined { return i > 0 ? a : undefined; } function fn${id}(h: (q: f32, a: ${s.type}) => f32, a: ${s.type}, i: i32): f32 { let o = on${id}(a, i); return h(1., o); }`,
    (s, id) => `return fn${id}(gn${id}, ${s.path}, i);`,
  ),
  body(
    'ends its narrowing with a list assignment',
    (s) =>
      `let a: ${s.type} | undefined = ${s.path}; let z: ${s.type} | undefined = undefined; if (a !== undefined) { [a] = [z]; return ${value(s, 'a')}; } return 1.;`,
  ),
  called(
    'makes it a default beside a held function',
    (s, id) =>
      `function gn${id}(a: ${s.type}): f32 { return ${value(s, 'a')}; } function fn${id}(h: (a: ${s.type}) => f32, a: ${s.type}): f32 { const q = (z: ${s.type} = a): f32 => h(z); return q(); }`,
    (s, id) => `return fn${id}(gn${id}, ${s.path});`,
  ),
  called(
    'passes it to a held function in a loop condition',
    (s, id) =>
      `function gn${id}(a: ${s.type}): f32 { return ${value(s, 'a')}; } function fn${id}(a: ${s.type}): f32 { return 2. * ${value(s, 'a')}; }`,
    (s, id) =>
      `const h: (a: ${s.type}) => f32 = i > 0 ? fn${id} : gn${id}; let t = 0.; while (t < h(${s.path})) { t += 1.; } return t;`,
  ),
];
