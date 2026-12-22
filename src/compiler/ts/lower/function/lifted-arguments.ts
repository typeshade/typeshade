import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FunctionArgument } from '../../function-values/made-function.js';

interface LiftedArgument {
  readonly made: FuncDecl;
  readonly said: readonly TsCompilerDiagnostic[];
}

export class LiftedArguments {
  private readonly byNode = new Map<FunctionArgument, Map<FuncDecl, LiftedArgument>>();

  of(
    node: FunctionArgument,
    owner: FuncDecl,
    diagnostics: TsCompilerDiagnostic[],
    lift: () => FuncDecl | undefined,
  ): FuncDecl | undefined {
    const had = this.byNode.get(node)?.get(owner);
    if (had !== undefined) {
      diagnostics.push(...had.said.filter((d) => !diagnostics.includes(d)));
      return had.made;
    }
    const before = diagnostics.length;
    const made = lift();
    if (made === undefined) return undefined;
    const byOwner = this.byNode.get(node) ?? new Map<FuncDecl, LiftedArgument>();
    this.byNode.set(node, byOwner);
    byOwner.set(owner, { made, said: diagnostics.slice(before) });
    return made;
  }
}
