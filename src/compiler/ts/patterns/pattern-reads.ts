// Implements: Rule 6.3 (docs/language-design.md; traced in reqs/).

import { NodeFlags } from 'typescript/ast';
import type {
  BindingName,
  BindingPattern,
  Expression,
  Identifier,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayBindingPattern,
  isIdentifier,
  isObjectBindingPattern,
  isObjectLiteralExpression,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import { functionAround } from '../lower/closures.js';
import { mathDeclarationOf } from '../math-binding.js';
import { patternRefusal } from './pattern-refusal.js';
import { isNamePath, isStaticPath } from './static-path.js';
import { isStageCall } from '../stage-call.js';
import { partsOf, takersOf, writtenSource, type WrittenPart } from './written-parts.js';

export type Text =
  { readonly node: Node } | { readonly text: string; readonly at: Node; readonly declares?: true };

export interface HiddenName {
  readonly name: string;
  readonly of: BindingName;
  readonly value: readonly Text[];
  readonly positions?: number;
}

export interface Declared {
  readonly text: readonly Text[];
  readonly hidden?: HiddenName;
}

type Fresh = () => string;

const isInModule = (decl: VariableDeclaration): boolean =>
  functionAround(decl) === undefined &&
  isVariableDeclarationList(decl.parent) &&
  isVariableStatement(decl.parent.parent);

const isConst = (decl: VariableDeclaration): boolean =>
  isVariableDeclarationList(decl.parent) && (decl.parent.flags & NodeFlags.Const) !== 0;

const named = (name: Identifier, value: readonly Text[]): Declared => ({
  text: [{ node: name }, { text: ' = ', at: name }, ...value],
});

const isEmptyObject = (pattern: BindingPattern): boolean =>
  isObjectBindingPattern(pattern) && pattern.elements.length === 0;

const isPathText = ([first, ...rest]: readonly Text[]): boolean =>
  first !== undefined &&
  (rest.length > 0 || 'text' in first || isNamePath(first.node as Expression));

class Reads {
  private readonly evaluated: Declared[] = [];
  private readonly afterwards: Declared[] = [];

  constructor(
    private readonly decl: VariableDeclaration,
    private readonly fresh: Fresh,
    private readonly inModule: boolean,
  ) {}

  declared(): Declared[] {
    return [...this.evaluated, ...this.afterwards];
  }

  source(pattern: BindingPattern, source: Expression): void {
    const isStatic = isStaticPath(source);
    if (isStatic && isEmptyObject(pattern)) return;
    const isPath = isStatic || (this.inModule && isNamePath(source));
    if (isPath && isObjectBindingPattern(pattern) && !isEmptyObject(pattern))
      this.parts(pattern, [{ node: source }], source);
    else if (this.inModule) this.read(pattern, [{ node: source }], source);
    else this.read(pattern, this.hide(source), source);
  }

  take(patterns: readonly BindingPattern[], parts: readonly WrittenPart[]): void {
    const takers = patterns.flatMap(takersOf);
    for (const { key, value } of parts) {
      const names = takers.filter((taker) => taker.key === key).map((taker) => taker.name);
      this.give(names, value);
    }
  }

  private give(names: readonly BindingName[], value: Expression): void {
    const [only] = names;
    const patterns = names.filter((name): name is BindingPattern => !isIdentifier(name));
    const parts = patterns.length === names.length ? partsOf(patterns, value) : undefined;
    if (only !== undefined && parts !== undefined) this.take(patterns, parts);
    else if (only === undefined || names.length > 1) {
      const base = this.hide(value);
      for (const name of names) this.read(name, base, value);
    } else if (isIdentifier(only)) this.evaluated.push(named(only, [{ node: value }]));
    else this.source(only, writtenSource(value));
  }

  private parts(pattern: BindingPattern, base: readonly Text[], from: Expression): void {
    const inArray = isArrayBindingPattern(pattern);
    for (const { key, name } of takersOf(pattern)) {
      const part = { text: inArray ? `[${key}]` : `.${key}`, at: name.parent };
      this.read(name, [...base, part], from);
    }
  }

  private read(name: BindingName, value: readonly Text[], from: Expression): void {
    if (isIdentifier(name)) this.afterwards.push(named(name, value));
    else if (!this.inModule || (isEmptyObject(name) && name !== this.decl.name)) {
      this.afterwards.push({ text: [{ node: name }, { text: ' = ', at: name }, ...value] });
    } else if (isObjectBindingPattern(name) && !isEmptyObject(name) && isPathText(value))
      this.parts(name, value, from);
    else {
      const type = name === this.decl.name ? this.decl.type : undefined;
      const positions = isArrayBindingPattern(name) ? name.elements.length : undefined;
      this.parts(name, this.hold(value, from, this.afterwards, type, positions), from);
    }
  }

  private hide(value: Expression): readonly Text[] {
    const text = [{ node: value }];
    return isStaticPath(value) ? text : this.hold(text, value, this.evaluated);
  }

  private hold(
    value: readonly Text[],
    holds: Expression,
    into: Declared[],
    type?: Node,
    positions?: number,
  ): readonly Text[] {
    const name = this.fresh();
    const typed: Text[] = type === undefined ? [] : [{ text: ': ', at: holds }, { node: type }];
    into.push({
      text: [
        { text: name, at: holds, declares: true },
        ...typed,
        { text: ' = ', at: holds },
        ...value,
      ],
      hidden: {
        name,
        of: this.decl.name,
        value,
        ...(positions === undefined ? {} : { positions }),
      },
    });
    return [{ text: name, at: holds }];
  }
}

const isRewrittenToItself = (decl: VariableDeclaration, made: readonly Declared[]): boolean =>
  made.some(
    ({ text: [first] }) => first !== undefined && 'node' in first && first.node === decl.name,
  );

export function readsOf(
  decl: VariableDeclaration,
  fresh: Fresh,
  isByParts: boolean,
): Declared[] | undefined {
  const made = readsIn(decl, fresh, isByParts);
  return made === undefined || isRewrittenToItself(decl, made) ? undefined : made;
}

function readsIn(
  decl: VariableDeclaration,
  fresh: Fresh,
  isByParts: boolean,
): Declared[] | undefined {
  if (decl.initializer !== undefined && isStageCall(decl.initializer)) return undefined;
  if (isIdentifier(decl.name) || decl.initializer === undefined) return undefined;
  const inModule = isInModule(decl);
  if (inModule && !isConst(decl)) return undefined;
  if (mathDeclarationOf(decl, decl.getSourceFile()) !== undefined) return undefined;
  if (patternRefusal(decl) !== undefined) return undefined;
  const pattern = decl.name;
  const source = writtenSource(decl.initializer);
  const reads = new Reads(decl, fresh, inModule);
  const parts = decl.type === undefined ? partsOf([pattern], source) : undefined;
  if (inModule) {
    if (parts === undefined && isObjectLiteralExpression(source)) return undefined;
    if (parts !== undefined) reads.take([pattern], parts);
    else reads.source(pattern, source);
    return reads.declared();
  }
  if (decl.type !== undefined) return undefined;
  if (parts !== undefined) {
    if (!isByParts) return undefined;
    reads.take([pattern], parts);
  } else if (isObjectBindingPattern(pattern) && isStaticPath(source)) {
    reads.source(pattern, source);
  } else return undefined;
  return reads.declared();
}
