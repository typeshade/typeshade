import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';

export class InstanceSaid {
  private readonly said = new Map<FuncDecl, readonly TsCompilerDiagnostic[]>();

  keep(instance: FuncDecl, said: readonly TsCompilerDiagnostic[]): void {
    this.said.set(instance, said);
  }

  give(said: readonly TsCompilerDiagnostic[], into: TsCompilerDiagnostic[]): undefined {
    for (const d of said) if (!into.includes(d)) into.push(d);
    return undefined;
  }

  deliver(instance: FuncDecl, into: TsCompilerDiagnostic[]): FuncDecl {
    this.give(this.said.get(instance) ?? [], into);
    return instance;
  }
}
