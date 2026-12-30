import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { u32T } from '../../ir/types.js';
import type { WordRoot } from '../memory-words.js';
import { assign, bin, cmp, index, lit, ref } from './expr.js';

const KEY_WORD_BITS = 28;

export const KEY_ROOTS = 2 ** (32 - KEY_WORD_BITS);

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
  elements: (root: number) => Expr,
  own: (name: string) => string,
): FuncDecl[] {
  const wordsIn = (r: number): Expr => {
    const { fixed, stride } = roots[r]!;
    return stride === 0 ? lit(fixed) : bin('+', lit(fixed), bin('*', elements(r), lit(stride)));
  };
  const physical = (word: Expr, r: number): Expr =>
    roots[r]!.space === 'workgroup' ? bin('+', word, bin('*', wg, lit(roots[r]!.fixed))) : word;
  const key = (r: number, w: Expr): Expr => bin('|', bin('<<', lit(r), lit(KEY_WORD_BITS)), w);
  const rootP = ref(own('root'), u32T);
  const wordP = ref(own('word'), u32T);
  const bitsP = ref(own('bits'), u32T);
  const loadBody: Stmt[] = [
    {
      s: 'switch',
      scrut: rootP,
      cases: roots.map((_, r) => {
        const P = ref(own(`p${String(r)}`), u32T);
        const K = ref(own(`k${String(r)}`), u32T);
        const I = ref(own(`i${String(r)}`), u32T);
        return {
          values: [r],
          body: [
            {
              s: 'if',
              arms: [{ cond: cmp('>=', wordP, wordsIn(r)), body: [{ s: 'return', expr: lit(0) }] }],
            },
            { s: 'let', name: P.name, expr: physical(wordP, r) },
            { s: 'let', name: K.name, expr: key(r, P) },
            {
              s: 'for',
              init: { s: 'var', name: I.name, type: u32T, init: count },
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
      { name: rootP.name, type: u32T },
      { name: wordP.name, type: u32T },
    ],
    ret: u32T,
    body: loadBody,
  };
  const storeFn: FuncDecl = {
    name: '_phStore',
    params: [
      { name: rootP.name, type: u32T },
      { name: wordP.name, type: u32T },
      { name: bitsP.name, type: u32T },
    ],
    ret: { kind: 'void' },
    body: [
      {
        s: 'switch',
        scrut: rootP,
        cases: roots.map((_, r) => ({
          values: [r],
          body: [
            {
              s: 'if',
              arms: [
                {
                  cond: cmp('<', wordP, wordsIn(r)),
                  body: [
                    assign(index(keys, count, u32T), key(r, physical(wordP, r))),
                    assign(index(values, count, u32T), bitsP),
                    assign(count, bin('+', count, lit(1))),
                  ],
                },
              ],
            },
          ],
        })),
        defaultBody: [],
      },
    ],
  };
  return [loadFn, storeFn];
}
