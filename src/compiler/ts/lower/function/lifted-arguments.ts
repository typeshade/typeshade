import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { FunctionArgument } from '../../function-values/made-function.js';
import type { InstanceSaid } from './instance-said.js';

export class LiftedArguments {
  private readonly byNode = new Map<FunctionArgument, Map<FuncDecl, FuncDecl>>();

  constructor(private readonly said: InstanceSaid) {}

  liftOnce(
    node: FunctionArgument,
    owner: FuncDecl,
    into: TsCompilerDiagnostic[],
    lift: () => FuncDecl | undefined,
  ): FuncDecl | undefined {
    const had = this.byNode.get(node)?.get(owner);
    if (had !== undefined) return this.said.deliver(had, into);
    const from = into.length;
    const made = lift();
    if (made === undefined) return undefined;
    this.byNode.set(node, new Map([...(this.byNode.get(node) ?? []), [owner, made]]));
    this.said.keep(made, into.slice(from));
    return made;
  }
}
