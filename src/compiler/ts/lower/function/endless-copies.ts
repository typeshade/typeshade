import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../../diagnostic.js';
import { optionalInner } from '../../optional.js';
import { currentTypeArguments } from '../../generics.js';
import { unionMembers } from '../../union/registry.js';

const MOST_TIMES_GROWN = 5;

export interface AskedCopy {
  readonly name: string;
  readonly shown: string;
  readonly handsFunctions: boolean;
  readonly node: ts.Node;
}

interface RunningCopy {
  readonly name: string;
  readonly levels: number;
  readonly key: string | undefined;
  readonly stub: FuncDecl;
}

const levelsOf = (type: ShaderType): number => {
  const inner = optionalInner(type);
  if (inner !== undefined) return levelsOf(inner);
  const members = unionMembers(type);
  if (members !== undefined) return 1 + Math.max(...members.map(levelsOf));
  return type.kind === 'array' ? 1 + levelsOf(type.elem) : 0;
};

const levelsNow = (): number =>
  Math.max(0, ...[...(currentTypeArguments()?.values() ?? [])].map(levelsOf));

function typeParametersAround(node: ts.Node): Set<string> {
  const names = new Set<string>();
  for (let at: ts.Node | undefined = node; at !== undefined; at = at.parent)
    if (ts.isFunctionLike(at) || ts.isClassLike(at))
      for (const p of at.typeParameters ?? []) names.add(p.name.text);
  return names;
}

function writesFixedTypes(node: ts.Node): boolean {
  if (!ts.isCallExpression(node) || node.typeArguments === undefined) return false;
  const open = typeParametersAround(node);
  const isFixed = (type: ts.Node): boolean =>
    !(ts.isIdentifier(type) && open.has(type.text)) &&
    ts.forEachChild(type, (child) => !isFixed(child)) !== true;
  return node.typeArguments.every(isFixed);
}

export class RunningCopies {
  private readonly running: RunningCopy[] = [];
  private readonly endless = new Set<string>();

  enter(name: string, stub: FuncDecl, key?: string): void {
    this.running.push({ name, levels: levelsNow(), key, stub });
  }

  leave(): void {
    this.running.pop();
  }

  withKey(key: string): FuncDecl | undefined {
    return this.running.find((copy) => copy.key === key)?.stub;
  }

  refuse(
    { name, shown, handsFunctions, node }: AskedCopy,
    sourceFile: ts.SourceFile,
    diagnostics: TsCompilerDiagnostic[],
  ): boolean {
    const copies = this.running.filter((copy) => copy.name === name);
    if (copies.length === 0) return false;
    const levels = copies.map((copy) => copy.levels);
    const grows = levelsNow() > Math.max(...levels) && !writesFixedTypes(node);
    const grown = levels.filter((level, i) => level > Math.max(...levels.slice(0, i))).length;
    if (grows && grown > MOST_TIMES_GROWN) this.endless.add(name);
    if (!handsFunctions && !(grows && this.endless.has(name))) return false;
    const message = handsFunctions
      ? `"${shown}" calls itself, through the functions it is handed, with a function made ` +
        `anew for each call, so there is no last copy of it to compile. This is not supported yet ` +
        `(change 0163).`
      : `"${shown}" calls itself with new type arguments each time, so there is no last copy of ` +
        `it to compile. Call it with the type arguments it has, or with ones that repeat (Rule 8.9).`;
    const said = makeDiagnostic(sourceFile, node, message, TS_CODES.RECURSION);
    if (!diagnostics.some((d) => d.start === said.start && d.message === message))
      diagnostics.push(said);
    return true;
  }
}
