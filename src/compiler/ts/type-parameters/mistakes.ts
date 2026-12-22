import ts from 'typescript';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { writtenText } from '../written-context.js';
import { constraintsIn, type Constraints } from './constraints.js';
import { memberReadsIn, narrowedIn } from './member-reads.js';
import { constraintToWrite, withoutTheCircle } from './remedy.js';
import { scopesOf, type Scopes } from './scopes.js';

type Parameter = ts.TypeParameterDeclaration;

export interface TypeParameterMistake {
  readonly at: ts.Node;
  readonly also: readonly ts.Node[];
  readonly code: TsCode;
  readonly message: () => string;
}

function typeParametersIn(sourceFile: ts.SourceFile): readonly Parameter[] {
  const out: Parameter[] = [];
  const visit = (at: ts.Node): void => {
    const holds = ts.isFunctionLike(at.parent) || ts.isClassLike(at.parent);
    if (ts.isTypeParameterDeclaration(at) && holds) out.push(at);
    ts.forEachChild(at, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return out;
}

function readsIn(
  sourceFile: ts.SourceFile,
  scopes: Scopes,
  { parameterNamed, givesNoMembers }: Constraints,
): ReadonlyMap<Parameter, readonly ts.Identifier[]> {
  const out = new Map<Parameter, ts.Identifier[]>();
  const isNarrowed = narrowedIn(scopes);
  for (const { of, member } of memberReadsIn(sourceFile, scopes)) {
    const parameter = parameterNamed(of.type);
    if (parameter === undefined || !givesNoMembers(parameter) || isNarrowed(of)) continue;
    const reads = out.get(parameter) ?? [];
    out.set(parameter, reads);
    reads.push(member);
  }
  return out;
}

export function typeParameterMistakes(
  sourceFile: ts.SourceFile,
  trustsImports = false,
): readonly TypeParameterMistake[] {
  const parameters = typeParametersIn(sourceFile);
  if (parameters.length === 0) return [];
  const scopes = scopesOf(sourceFile);
  if (scopes.get('Object')?.some(({ node }) => ts.isInterfaceDeclaration(node))) return [];
  const constraints = constraintsIn(scopes, trustsImports);
  const { leadsTo, isCircular } = constraints;
  const reads = readsIn(sourceFile, scopes, constraints);

  const out: TypeParameterMistake[] = [];
  const told = new Set<Parameter>();
  for (const parameter of parameters) {
    if (told.has(parameter) || !isCircular(parameter)) continue;
    const around = new Set([parameter]);
    for (const of of around) for (const p of parameters) if (leadsTo(p).includes(of)) around.add(p);
    around.forEach((p) => told.add(p));
    out.push({
      at: parameter.constraint!,
      also: [...around].flatMap((p) => [
        ...(p !== parameter && isCircular(p) ? [p.constraint!] : []),
        ...(reads.get(p) ?? []),
      ]),
      code: TS_CODES.UNKNOWN_TYPE,
      message: () =>
        `Type parameter "${parameter.name.text}" extends itself: its constraint, ` +
        `${writtenText(parameter.constraint!)}, leads back to "${parameter.name.text}". ` +
        `Write ${withoutTheCircle(parameter, constraints)}.`,
    });
  }
  for (const [parameter, members] of reads) {
    if (told.has(parameter)) continue;
    const [first, ...rest] = members;
    const why =
      parameter.constraint === undefined
        ? `"${parameter.name.text}" has no constraint`
        : `The constraint of "${parameter.name.text}", ` +
          `${writtenText(parameter.constraint)}, gives no members`;
    out.push({
      at: first!,
      also: rest,
      code: TS_CODES.UNKNOWN_NAME,
      message: () =>
        `${why}, so a value of it has no "${first!.text}". ` +
        constraintToWrite(parameter, members, scopes),
    });
  }
  return out;
}

function chainOf(member: ts.Node): ts.Node {
  let at = member.parent;
  for (;;) {
    const { parent } = at;
    const goesOn =
      (ts.isPropertyAccessExpression(parent) ||
        ts.isElementAccessExpression(parent) ||
        ts.isCallExpression(parent) ||
        ts.isNonNullExpression(parent) ||
        ts.isParenthesizedExpression(parent)) &&
      parent.expression === at;
    if (!goesOn) return at;
    at = parent;
  }
}

const SAID_OF_A_MEMBER: ReadonlySet<string | undefined> = new Set([
  TS_CODES.UNKNOWN_NAME,
  TS_CODES.UNKNOWN_FN,
  TS_CODES.CLASS_MEMBER,
  TS_CODES.TYPE_MISMATCH,
]);

function isOfTheRead(d: TsCompilerDiagnostic, member: ts.Node, sourceFile: ts.SourceFile): boolean {
  if (d.category !== 'error' || !SAID_OF_A_MEMBER.has(d.code)) return false;
  const read = member.parent;
  if (!ts.isPropertyAccessExpression(read)) return d.start === member.getStart(sourceFile);
  const chain = chainOf(member);
  const end = d.start + d.length;
  if (d.start < chain.getStart(sourceFile) || end > chain.getEnd()) return false;
  if (end <= read.expression.getEnd()) return false;
  let inner = false;
  for (let at = chain; at !== read; at = (at as ts.CallExpression).expression) {
    const parts = ts.isCallExpression(at)
      ? at.arguments
      : ts.isElementAccessExpression(at)
        ? [at.argumentExpression]
        : [];
    inner ||= parts.some((p) => d.start >= p.getStart(sourceFile) && end <= p.getEnd());
  }
  return !inner;
}

export function refuseTypeParameterMistakes(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const mistakes = typeParameterMistakes(sourceFile);
  if (mistakes.length === 0) return;
  const reads = mistakes.flatMap((m) => [m.at, ...m.also]).filter(ts.isIdentifier);
  const kept = diagnostics.filter((d) => !reads.some((r) => isOfTheRead(d, r, sourceFile)));
  diagnostics.splice(0, diagnostics.length, ...kept);
  for (const { at, message, code } of mistakes)
    diagnostics.push(makeDiagnostic(sourceFile, at, message(), code));
}
