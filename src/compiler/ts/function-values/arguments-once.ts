// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { lowerIntoPlace } from '../lower/counter-reading.js';

const isObject = (t: ShaderType): boolean => t.kind === 'struct' || t.kind === 'array';

function isPlace(e: Expr): boolean {
  if (e.op === 'member' || e.op === 'index') return isPlace(e.base);
  return e.op === 'varref' || e.op === 'param';
}

export function argumentsOnce(
  args: readonly Expression[],
  want: (i: number) => ShaderType | undefined,
  writes: (i: number) => boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
): readonly Expr[] | undefined {
  if (!scope.canHoist()) return undefined;
  return scope.keepingIf(
    () => {
      const before = scope.hoistMark();
      const values = args.map((arg, i) => lowerIntoPlace(arg, want(i), sourceFile, scope, []));
      if (scope.hoistMark() === before) return undefined;
      const once: Expr[] = [];
      for (const [i, value] of values.entries()) {
        if (value === undefined) return undefined;
        const staysThere = isObject(value.type) && isPlace(value) && !scope.runsCode(value);
        if (staysThere || value.op === 'lit') once.push(value);
        else if (writes(i)) once.push(scope.hoistVar('_arg', value, args[i]!));
        else once.push(scope.hoistOperand('_arg', value, args[i]!));
      }
      return once;
    },
    (once) => once !== undefined,
  );
}
