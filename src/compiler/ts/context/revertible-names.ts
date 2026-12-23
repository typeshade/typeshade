import type { Node } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { Binding } from '../binding-model.js';

export abstract class RevertibleNames {
  private readonly takenIr = new Set<string>();
  private readonly byIr = new Map<string, Binding>();
  private readonly chainAliases = new Map<Node, (() => Expr) | undefined>();
  private readonly undo: (() => void)[] = [];

  protected abstract namesModuleDecl(name: string): boolean;

  protected namesMark(): number {
    return this.undo.length;
  }

  protected revertNames(mark: number): void {
    while (this.undo.length > mark) this.undo.pop()!();
  }

  protected takeIrName(name: string): void {
    if (this.takenIr.has(name)) return;
    this.takenIr.add(name);
    this.undo.push(() => this.takenIr.delete(name));
  }

  protected bindIr(ir: string, binding: Binding): void {
    const before = this.byIr.get(ir);
    this.byIr.set(ir, binding);
    this.undo.push(() => {
      if (before === undefined) this.byIr.delete(ir);
      else this.byIr.set(ir, before);
    });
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
    const before = this.chainAliases.get(node);
    this.chainAliases.set(node, make);
    this.undo.push(() => this.chainAliases.set(node, before));
  }

  withChainAlias<R>(node: Node, make: () => Expr, read: () => R): R {
    const before = this.chainAliases.get(node);
    this.setChainAlias(node, make);
    try {
      return read();
    } finally {
      this.setChainAlias(node, before);
    }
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
