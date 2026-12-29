import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';

const refusedInstances = new WeakSet<FuncDecl>();
const saidByAnInstance = new WeakSet<TsCompilerDiagnostic>();

function noteRefused(instance: FuncDecl, said: readonly TsCompilerDiagnostic[]): void {
  for (const d of said) {
    if (d.category !== 'error' || saidByAnInstance.has(d)) continue;
    saidByAnInstance.add(d);
    refusedInstances.add(instance);
  }
}

export const isRefusedInstance = (instance: FuncDecl): boolean => refusedInstances.has(instance);

export class InstanceSaid {
  private readonly said = new Map<FuncDecl, readonly TsCompilerDiagnostic[]>();

  keep(instance: FuncDecl, said: readonly TsCompilerDiagnostic[]): void {
    this.said.set(instance, said);
    noteRefused(instance, said);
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
