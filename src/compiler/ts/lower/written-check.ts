import ts from "typescript";
import {
  elementReadings,
  readingsFrom,
  refuseTwoReadings,
} from "../abstract-const.js";
import { declarationOf } from "../abstract-const/declaration-of.js";
import type { Reading } from "../abstract-const/reading.js";
import { freshWalk } from "../abstract-const/reading-walk.js";
import type { TwoReadings } from "../abstract-const/readings-refusals.js";
import { identifiersNamed } from "../abstract-const/syntax-lookup.js";
import {
  readingsAtType,
  type WrittenInteger,
} from "../abstract-const/written-readings.js";
import { skipParenNodes } from "../abstract-const/written-syntax.js";
import type { TsCompilerDiagnostic } from "../diagnostic.js";
import { readsRefused } from "./written-unsettled.js";
import { writtenTypeNode, type WrittenShape } from "./written-shape.js";

export interface WrittenSite {
  readonly sourceFile: ts.SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly earlier: readonly TsCompilerDiagnostic[];
  readonly refused: Set<ts.Node>;
  readonly unsettled: Set<ts.Node>;
  readonly seen: Set<string>;
}

export interface WrittenPlace {
  readonly own: string;
  readonly elements: string;
}

export const quoted = (name: string): WrittenPlace => ({
  own: `"${name}"`,
  elements: `the elements of "${name}"`,
});

const statementAround = (node: ts.Node): ts.Node => {
  let n = node;
  while (n.parent !== undefined && !ts.isStatement(n)) n = n.parent;
  return n;
};

function saidAlready(node: ts.Node, site: WrittenSite): boolean {
  const start = node.getStart(site.sourceFile);
  const end = node.getEnd();
  const widest = statementAround(node).getWidth(site.sourceFile);
  return site.earlier.some(
    (d) =>
      d.category === "error" &&
      d.start !== undefined &&
      d.start < end &&
      d.start + d.length > start &&
      d.length <= widest,
  );
}

export function refuseAt(
  node: ts.Expression,
  type: WrittenInteger,
  readings: TwoReadings,
  place: string,
  site: WrittenSite,
): void {
  if (
    site.refused.has(node) ||
    saidAlready(node, site) ||
    readsRefused(node, site)
  )
    return;
  site.refused.add(node);
  const inexact =
    readings.unproven !== true && !Number.isSafeInteger(readings.ts);
  refuseTwoReadings(site.sourceFile, site.diagnostics, {
    node,
    operation: node.parent,
    operator: type,
    readings: inexact ? { ...readings, noEdit: true } : readings,
    peer: type,
    target: false,
    written: place,
  });
}

function checkStored(
  array: ts.Identifier,
  shape: WrittenShape,
  place: WrittenPlace,
  site: WrittenSite,
): boolean {
  const d = declarationOf(array.text, array);
  if (
    d === undefined ||
    !ts.isVariableDeclaration(d) ||
    writtenTypeNode(d) !== undefined
  ) {
    return false;
  }
  const init =
    d.initializer === undefined ? undefined : skipParenNodes(d.initializer);
  if (init === undefined || !ts.isArrayLiteralExpression(init)) return false;
  checkWritten(init, shape, place, site);
  for (const id of identifiersNamed(site.sourceFile, array.text)) {
    const access = id.parent;
    if (!ts.isElementAccessExpression(access) || access.expression !== id)
      continue;
    const store = access.parent;
    if (
      ts.isBinaryExpression(store) &&
      store.left === access &&
      store.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      declarationOf(id.text, id) === d &&
      shape.kind === "array"
    ) {
      checkWritten(
        store.right,
        shape.element,
        { own: place.elements, elements: place.elements },
        site,
      );
    }
  }
  return true;
}

function elementsDiffering(
  node: ts.Expression,
  type: WrittenInteger,
  site: WrittenSite,
): TwoReadings | undefined {
  let xs: Reading[] | undefined;
  try {
    xs = elementReadings(node, site.sourceFile, freshWalk());
  } catch {
    return { u32: NaN, ts: NaN, unproven: true };
  }
  return xs === undefined ? undefined : readingsAtType(xs, type);
}

export function checkWritten(
  node: ts.Expression,
  shape: WrittenShape | undefined,
  place: WrittenPlace,
  site: WrittenSite,
): void {
  if (shape === undefined) return;
  const key = `${String(node.pos)}:${String(node.end)}:${JSON.stringify(shape)}`;
  if (site.seen.has(key)) return;
  site.seen.add(key);
  if (shape.kind === "scalar") {
    const readings = readingsAtType(readingsFrom(node), shape.type);
    if (readings !== undefined)
      refuseAt(node, shape.type, readings, place.own, site);
    return;
  }
  const n = skipParenNodes(node);
  if (
    ts.isAsExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isNonNullExpression(n)
  ) {
    checkWritten(n.expression, shape, place, site);
    return;
  }
  if (ts.isConditionalExpression(n)) {
    checkWritten(n.whenTrue, shape, place, site);
    checkWritten(n.whenFalse, shape, place, site);
    return;
  }
  if (shape.kind === "struct") {
    checkStruct(n, shape, place, site);
    return;
  }
  const element = shape.element;
  const inner = { own: place.elements, elements: place.elements };
  if (ts.isArrayLiteralExpression(n)) {
    for (const e of n.elements) {
      if (!ts.isSpreadElement(e)) checkWritten(e, element, inner, site);
    }
  } else if (
    ts.isCallExpression(n) &&
    ts.isIdentifier(n.expression) &&
    n.expression.text === "array"
  ) {
    for (const e of n.arguments) checkWritten(e, element, inner, site);
  } else if (element.kind === "scalar") {
    if (ts.isIdentifier(n) && checkStored(n, shape, place, site)) return;
    const readings = elementsDiffering(n, element.type, site);
    if (readings !== undefined) {
      refuseAt(
        node,
        element.type,
        { ...readings, noEdit: true },
        place.elements,
        site,
      );
    }
  }
}

function checkStruct(
  n: ts.Expression,
  shape: WrittenShape & { readonly kind: "struct" },
  place: WrittenPlace,
  site: WrittenSite,
): void {
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    if (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      writtenTypeNode(d) === undefined
    ) {
      const init =
        d.initializer === undefined ? undefined : skipParenNodes(d.initializer);
      if (init !== undefined && ts.isObjectLiteralExpression(init)) {
        checkStruct(init, shape, place, site);
      }
    }
    return;
  }
  if (!ts.isObjectLiteralExpression(n)) return;
  for (const p of n.properties) {
    const value = ts.isPropertyAssignment(p)
      ? p.initializer
      : ts.isShorthandPropertyAssignment(p)
        ? p.name
        : undefined;
    if (
      value === undefined ||
      !(ts.isIdentifier(p.name!) || ts.isStringLiteral(p.name!))
    )
      continue;
    const name = p.name.text;
    checkWritten(
      value,
      shape.member(name),
      {
        own: `"${name}" of "${shape.name}"`,
        elements: `the elements of "${name}" of "${shape.name}"`,
      },
      site,
    );
  }
}
