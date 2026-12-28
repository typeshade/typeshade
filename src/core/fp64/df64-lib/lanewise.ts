import { construct, fn, Let, member, type FuncDecl, type ShaderType } from '../../ir/index.js';
import { callFn } from '../../ir/call-fn.js';
import { fromPairs, lanePair, lanesOf, pairVecT, type Width } from './vector-types.js';

const isPair = (t: ShaderType): boolean => t.kind === 'vec';

const perLane = (t: ShaderType, n: Width): ShaderType =>
  t.kind === 'scalar' ? { kind: 'vec', n, elem: t.scalar } : pairVecT(n);

export function lanewise(n: Width, scalar: FuncDecl, name: string): FuncDecl {
  const params = Object.fromEntries(scalar.params.map((p) => [p.name, perLane(p.type, n)]));
  const ret = perLane(scalar.ret, n);
  return fn(name, params, (args) => {
    const results = lanesOf(n).map((c) =>
      Let(
        callFn(
          scalar.name,
          scalar.ret,
          ...scalar.params.map((p) =>
            isPair(p.type) ? lanePair(n, args[p.name]!, c) : member(args[p.name]!, c, p.type),
          ),
        ),
      ),
    );
    return isPair(scalar.ret) ? fromPairs(n, results) : construct(ret, results);
  }).decl;
}
