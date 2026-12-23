import type { Node } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { Binding } from '../binding-model.js';

export abstract class RevertibleNames {
  private readonly takenIr = new Set<string>();
  private readonly byIr = new Map<string, Binding>();
  private readonly chainAliases = new Map<Node, (() => Expr) | undefined>();

  protected abstract namesModuleDecl(name: string): boolean;

  protected takeIrName(name: string): void {
    this.takenIr.add(name);
  }

  protected bindIr(ir: string, binding: Binding): void {
    this.byIr.set(ir, binding);
  }

  sourceNames(): Map<string, string> {
    return new Map([...this.byIr].map(([ir, b]) => [ir, b.name]));
  }

  resolveIr(name: string): Binding | undefined {
    return this.byIr.get(name);
  }

  defineTemp(prefix: string, type: ShaderType, mutable = false): string {
    const ir = this.allocIrName(prefix, (n) => this.namesModuleDecl(n));
    this.bindIr(ir, { kind: 'local', name: ir, type, mutable });
    return ir;
  }

  setChainAlias(node: Node, make: (() => Expr) | undefined): void {
    this.chainAliases.set(node, make);
  }

  chainAlias(node: Node): (() => Expr) | undefined {
    return this.chainAliases.get(node);
  }

  protected allocIrName(name: string, reserved: (n: string) => boolean = () => false): string {
    const free = (n: string): boolean => !this.takenIr.has(n) && !reserved(n);
    let candidate = name;
    for (let n = 1; !free(candidate); n++) candidate = `${name}_${n}`;
    this.takeIrName(candidate);
    return candidate;
  }
}
