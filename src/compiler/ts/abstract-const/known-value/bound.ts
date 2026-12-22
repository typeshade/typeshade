import ts from 'typescript';
import { calleeAt } from '../callee-at.js';
import { walkDeclarationOf } from '../walk-declaration.js';
import type { Decision } from './arrival.js';
import type { Call, KnownValues } from './known-value.js';
import { isTuple, truth, type Value } from './value.js';

const isMadeKnown = (v: Value): boolean =>
  v !== undefined && (isTuple(v) || v.converted || v.kind === 'bool');

class Dependence {
  private readonly seen = new Set<ts.Node>();

  constructor(private readonly values: KnownValues) {}

  within(n: ts.Node, call: Call | undefined): boolean {
    if (ts.isTypeNode(n)) return false;
    if (ts.isIdentifier(n)) return this.named(n, call);
    if (ts.isPropertyAccessExpression(n)) return this.within(n.expression, call);
    if (ts.isPropertyAssignment(n)) return this.within(n.initializer, call);
    return ts.forEachChild(n, (c) => this.within(c, call) || undefined) === true;
  }

  private named(id: ts.Identifier, call: Call | undefined): boolean {
    let d: ts.Node | undefined = walkDeclarationOf(id.text, id);
    if (d === undefined) {
      const body = calleeAt(id.text, id, Infinity)?.body;
      if (body === undefined || this.seen.has(body)) return false;
      this.seen.add(body);
      return this.within(body, call);
    }
    const v = this.values.at(id, call);
    if (v !== undefined) return isMadeKnown(v);
    if (this.seen.has(d)) return false;
    this.seen.add(d);
    while (ts.isBindingElement(d)) d = d.parent.parent;
    if (ts.isParameter(d)) return this.parameter(d, call);
    return !ts.isVariableDeclaration(d) || this.variable(d, call);
  }

  private parameter(d: ts.ParameterDeclaration, call: Call | undefined): boolean {
    if (!ts.isIdentifier(d.name) || this.values.usesOf(d).stores.length > 0) return true;
    const given = this.values.given(d, call);
    if (given === undefined) return false;
    return given.e === undefined || this.within(given.e, given.call);
  }

  private variable(d: ts.VariableDeclaration, call: Call | undefined): boolean {
    const holder = d.parent.parent;
    if (ts.isForOfStatement(holder) || ts.isForInStatement(holder)) {
      return this.within(holder.expression, call);
    }
    if (ts.isIdentifier(d.name)) {
      const { stores } = this.values.usesOf(d);
      if (stores.length > 0 && !ts.isForStatement(holder)) return true;
      if (stores.some((s) => s.value !== undefined && this.within(s.value, call))) return true;
    }
    return d.initializer !== undefined && this.within(d.initializer, call);
  }
}

export const decisionOf =
  (values: KnownValues, call: Call | undefined) =>
  (condition: ts.Expression): Decision =>
    truth(values.at(condition, call)) ??
    (new Dependence(values).within(condition, call) ? 'bound' : 'free');
