import { describe, it } from 'vitest';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const FS = (decl: string, call: string): string => `"use typeshade"
${decl}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(${call}, 0., 0., 1.);
}
`;

const BASE = 'class B { m(x): f32 { const t = 3000000000 | 0; return f32(t) + f32(x); } }';
const SOUND = 'class B { m(x): f32 { const t: u32 = 3000000000 | 0; return f32(t) + f32(x); } }';

const REFUSAL =
  '"t" is 3000000000 on its u32 bits and -1294967296 in TypeScript, so the "f32()" does not say which value it means. Write "const t: u32 = 3000000000 | 0" for the u32 value.';

describe('a refusal in an inherited method that a copy per argument type reaches', () => {
  it('is said in both halves through this.m', () => {
    bothRefuse(
      FS(`${BASE}\nclass C extends B { k(): f32 { return this.m(u32(1)); } }`, 'new C().k()'),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said in both halves through super.m', () => {
    bothRefuse(
      FS(`${BASE}\nclass C extends B { k(): f32 { return super.m(u32(1)); } }`, 'new C().k()'),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said in both halves through a call on an instance of the subclass', () => {
    bothRefuse(FS(`${BASE}\nclass C extends B {}`, 'new C().m(u32(1))'), 'TS8003', REFUSAL);
  });

  it('is said in both halves through an override that calls super.m', () => {
    bothRefuse(
      FS(
        `${BASE}\nclass C extends B { m(x): f32 { return super.m(x) + 1.; } }`,
        'new C().m(u32(1))',
      ),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said in both halves through two levels of inheritance', () => {
    bothRefuse(
      FS(
        `${BASE}\nclass C extends B {}\nclass E extends C { k(): f32 { return this.m(u32(1)); } }`,
        'new E().k()',
      ),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said in both halves for a copy per handed function', () => {
    bothRefuse(
      FS(
        'class B { m(g: (a: f32) => f32): f32 { const t = 3000000000 | 0; return g(f32(t)); } }\nclass C extends B { k(): f32 { return this.m((a: f32) => a); } }',
        'new C().k()',
      ),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said once when the base class and the subclass both reach a copy', () => {
    bothRefuse(
      FS(
        `${BASE}\nclass C extends B { k(): f32 { return this.m(u32(1)); } }`,
        'new C().k() + new B().m(u32(2))',
      ),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said once when the subclass reaches two copies of two widths', () => {
    bothRefuse(
      FS(
        `${BASE}\nclass C extends B { k(): f32 { return this.m(u32(1)) + this.m(i32(1)); } }`,
        'new C().k()',
      ),
      'TS8003',
      REFUSAL,
    );
  });

  it('is said in both halves for a method whose callers decide its result', () => {
    bothRefuse(
      FS(
        'class B { m() { const t = 3000000000 | 0; return f32(t); } }\nclass C extends B { k(): f32 { return this.m(); } }',
        'new C().k()',
      ),
      'TS8003',
      REFUSAL,
    );
  });
});

describe('a sound inherited method that a copy per argument type reaches', () => {
  it('compiles through this.m', () => {
    bothTake(
      FS(`${SOUND}\nclass C extends B { k(): f32 { return this.m(u32(1)); } }`, 'new C().k()'),
    );
  });

  it('compiles through super.m and this.m at two widths', () => {
    bothTake(
      FS(
        'class B { m(x): f32 { return f32(x) + 1.; } }\nclass C extends B { k(): f32 { return super.m(u32(1)) + this.m(2.); } }',
        'new C().k()',
      ),
    );
  });

  it('compiles through two levels of inheritance', () => {
    bothTake(
      FS(
        `${SOUND}\nclass C extends B {}\nclass E extends C { k(): f32 { return this.m(u32(1)); } }`,
        'new E().k()',
      ),
    );
  });

  it('compiles when the subclass never calls the refused method', () => {
    bothTake(FS(`${BASE}\nclass C extends B { k(): f32 { return 1.; } }`, 'new C().k()'));
  });
});
