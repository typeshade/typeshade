import type {
  CallExpression,
  Identifier,
  Node,
  SourceFile,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isClassLikeDeclaration,
  isElementAccessExpression,
  isIdentifier,
  isInterfaceDeclaration,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isTypeParameterDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { writtenText } from '../written-context.js';
import {
  builtinArgumentsIn,
  builtinArgumentSentence,
  type BuiltinArgument,
} from './builtin-arguments.js';
import { constraintsIn, type Constraints } from './constraints.js';
import { memberReadsIn, narrowedIn } from './member-reads.js';
import { constraintToWrite, withoutTheCircle } from './remedy.js';
import { scopesOf, type Scopes } from './scopes.js';

type Parameter = TypeParameterDeclaration;

export interface TypeParameterMistake {
  readonly at: Node;
  readonly also: readonly Node[];
  readonly calls: readonly BuiltinArgument[];
  readonly code: TsCode;
  readonly message: () => string;
}

function typeParametersIn(sourceFile: SourceFile): readonly Parameter[] {
  const out: Parameter[] = [];
  const visit = (at: Node): void => {
    const holds = isCodeSignature(at.parent) || isClassLikeDeclaration(at.parent);
    if (isTypeParameterDeclaration(at) && holds) out.push(at);
    at.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return out;
}

function readsIn(
  sourceFile: SourceFile,
  scopes: Scopes,
  { parameterNamed, givesNoMembers }: Constraints,
): ReadonlyMap<Parameter, readonly Identifier[]> {
  const out = new Map<Parameter, Identifier[]>();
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
  sourceFile: SourceFile,
  trustsImports = false,
): readonly TypeParameterMistake[] {
  const parameters = typeParametersIn(sourceFile);
  if (parameters.length === 0) return [];
  const scopes = scopesOf(sourceFile);
  if (scopes.get('Object')?.some(({ node }) => isInterfaceDeclaration(node))) return [];
  const constraints = constraintsIn(scopes, trustsImports);
  const { leadsTo, isCircular } = constraints;
  const reads = readsIn(sourceFile, scopes, constraints);
  const passed = builtinArgumentsIn(sourceFile, scopes, constraints);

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
      calls: [...around].flatMap((p) => passed.get(p) ?? []),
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
      calls: passed.get(parameter) ?? [],
      code: TS_CODES.UNKNOWN_NAME,
      message: () =>
        `${why}, so a value of it has no "${first!.text}". ` +
        constraintToWrite(parameter, members, scopes),
    });
  }
  for (const [parameter, uses] of passed) {
    if (told.has(parameter) || reads.has(parameter)) continue;
    const [first, ...rest] = uses;
    out.push({
      at: first!.at,
      also: rest.map((use) => use.at),
      calls: uses,
      code: TS_CODES.TYPE_MISMATCH,
      message: () => builtinArgumentSentence(parameter, uses),
    });
  }
  return out;
}

function chainOf(member: Node): Node {
  let at = member.parent;
  for (;;) {
    const { parent } = at;
    const goesOn =
      (isPropertyAccessExpression(parent) ||
        isElementAccessExpression(parent) ||
        isCallExpression(parent) ||
        isNonNullExpression(parent) ||
        isParenthesizedExpression(parent)) &&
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

function isOfTheRead(d: TsCompilerDiagnostic, member: Node, sourceFile: SourceFile): boolean {
  if (d.category !== 'error' || !SAID_OF_A_MEMBER.has(d.code)) return false;
  const read = member.parent;
  if (!isPropertyAccessExpression(read)) return d.start === member.getStart(sourceFile);
  const chain = chainOf(member);
  const end = d.start + d.length;
  if (d.start < chain.getStart(sourceFile) || end > chain.getEnd()) return false;
  if (end <= read.expression.getEnd()) return false;
  let inner = false;
  for (let at = chain; at !== read; at = (at as CallExpression).expression) {
    const parts = isCallExpression(at)
      ? at.arguments
      : isElementAccessExpression(at)
        ? [at.argumentExpression]
        : [];
    inner ||= parts.some((p) => d.start >= p.getStart(sourceFile) && end <= p.getEnd());
  }
  return !inner;
}

const SAID_OF_AN_ARGUMENT: ReadonlySet<string | undefined> = new Set([
  TS_CODES.TYPE_MISMATCH,
  TS_CODES.MATH_ARGUMENT,
]);

const bare = (name: string): string => name.replace('Math.', '');

function sharesNameWithItsCaller({ call, name }: BuiltinArgument): boolean {
  let at: Node = call;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const { parent } = at;
  if (!isCallExpression(parent) || parent.expression === at) return false;
  const callee = parent.expression;
  const called = isPropertyAccessExpression(callee) ? callee.name : callee;
  return isIdentifier(called) && called.text === bare(name);
}

type Spots = ReadonlyMap<string, BuiltinArgument | 'argument'>;

const spotOf = (start: number, length: number): string => `${start} ${length}`;

function spotsOf(calls: readonly BuiltinArgument[], sourceFile: SourceFile): Spots {
  const out = new Map<string, BuiltinArgument | 'argument'>();
  const put = (n: Node, spot: BuiltinArgument | 'argument'): void => {
    const start = n.getStart(sourceFile);
    out.set(spotOf(start, n.getEnd() - start), spot);
  };
  for (const c of calls) {
    for (const argument of c.mine) put(argument, 'argument');
    if (!sharesNameWithItsCaller(c)) put(c.call, c);
  }
  return out;
}

function isOfTheCall(d: TsCompilerDiagnostic, spots: Spots): boolean {
  if (d.category !== 'error' || !SAID_OF_AN_ARGUMENT.has(d.code)) return false;
  const spot = spots.get(spotOf(d.start, d.length));
  if (spot === undefined || spot === 'argument') return spot === 'argument';
  return [spot.name, bare(spot.name)].some((n) => d.message.startsWith(n));
}

export function refuseTypeParameterMistakes(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const mistakes = typeParameterMistakes(sourceFile);
  if (mistakes.length === 0) return;
  const reads = mistakes.flatMap((m) => [m.at, ...m.also]).filter(isIdentifier);
  const spots = spotsOf(
    mistakes.flatMap((m) => m.calls),
    sourceFile,
  );
  const kept = diagnostics.filter(
    (d) => !reads.some((r) => isOfTheRead(d, r, sourceFile)) && !isOfTheCall(d, spots),
  );
  diagnostics.splice(0, diagnostics.length, ...kept);
  for (const { at, message, code } of mistakes)
    diagnostics.push(makeDiagnostic(sourceFile, at, message(), code));
}
