import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { u32T } from '../../ir/types.js';
import type { WordRoot } from '../memory-words.js';
import { assign, bin, cmp, index, lit, ref } from './ir-shorthand.js';

export interface WriteLog {
  readonly keys: Expr;
  readonly values: Expr;
  readonly count: Expr;
}

export function logAccessFunctions(
  roots: readonly WordRoot[],
  { keys, values, count }: WriteLog,
  wg: Expr,
  memory: (root: number, word: Expr) => Expr,
): FuncDecl[] {
  const physical = (word: Expr, r: number): Expr =>
    roots[r]!.space === 'workgroup' ? bin('+', word, bin('*', wg, lit(roots[r]!.fixed))) : word;
  const key = (r: number, w: Expr): Expr => bin('|', bin('<<', lit(r), lit(28)), w);
  const rootP = ref('root', u32T);
  const wordP = ref('word', u32T);
  const loadBody: Stmt[] = [
    {
      s: 'switch',
      scrut: rootP,
      cases: roots.map((_, r) => {
        const P = ref(`p${String(r)}`, u32T);
        const K = ref(`k${String(r)}`, u32T);
        const I = ref(`i${String(r)}`, u32T);
        return {
          values: [r],
          body: [
            { s: 'let', name: `p${String(r)}`, expr: physical(wordP, r) },
            { s: 'let', name: `k${String(r)}`, expr: key(r, P) },
            {
              s: 'for',
              init: { s: 'var', name: `i${String(r)}`, type: u32T, init: count },
              cond: cmp('>=', I, lit(1)),
              update: assign(I, bin('-', I, lit(1))),
              body: [
                {
                  s: 'if',
                  arms: [
                    {
                      cond: cmp('==', index(keys, bin('-', I, lit(1)), u32T), K),
                      body: [{ s: 'return', expr: index(values, bin('-', I, lit(1)), u32T) }],
                    },
                  ],
                },
              ],
            },
            { s: 'return', expr: memory(r, P) },
          ],
        } as { values: number[]; body: Stmt[] };
      }),
      defaultBody: [],
    },
    { s: 'return', expr: lit(0) },
  ];
  const loadFn: FuncDecl = {
    name: '_phLoad',
    params: [
      { name: 'root', type: u32T },
      { name: 'word', type: u32T },
    ],
    ret: u32T,
    body: loadBody,
  };
  const storeFn: FuncDecl = {
    name: '_phStore',
    params: [
      { name: 'root', type: u32T },
      { name: 'word', type: u32T },
      { name: 'bits', type: u32T },
    ],
    ret: { kind: 'void' },
    body: [
      {
        s: 'switch',
        scrut: rootP,
        cases: roots.map((_, r) => ({
          values: [r],
          body: [
            assign(index(keys, count, u32T), key(r, physical(wordP, r))),
            assign(index(values, count, u32T), ref('bits', u32T)),
          ],
        })),
        defaultBody: [],
      },
      assign(count, bin('+', count, lit(1))),
    ],
  };
  return [loadFn, storeFn];
}
