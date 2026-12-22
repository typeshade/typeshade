import ts from 'typescript';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import {
  givesNoMembers,
  isCircular,
  leadsTo,
  parameterText,
  withoutParameters,
} from './constraints.js';
import { writtenText } from '../written-context.js';
import { memberReadsOf } from './member-reads.js';
import { structWith } from './struct-with.js';

export interface TypeParameterMistake {
  readonly at: ts.Node;
  readonly also: readonly ts.Node[];
  readonly code: TsCode;
  readonly message: string;
}

const typeParametersOf = (sourceFile: ts.SourceFile): ts.TypeParameterDeclaration[] => {
  const out: ts.TypeParameterDeclaration[] = [];
  const visit = (at: ts.Node): void => {
    if (
      ts.isTypeParameterDeclaration(at) &&
      (ts.isFunctionLike(at.parent) || ts.isClassLike(at.parent))
    )
      out.push(at);
    ts.forEachChild(at, visit);
  };
  visit(sourceFile);
  return out;
};

const MISTAKES = new WeakMap<ts.SourceFile, readonly TypeParameterMistake[]>();

export function typeParameterMistakes(sourceFile: ts.SourceFile): readonly TypeParameterMistake[] {
  const known = MISTAKES.get(sourceFile) ?? mistakesIn(sourceFile);
  MISTAKES.set(sourceFile, known);
  return known;
}

const SAID_OF_A_READ: ReadonlySet<string | undefined> = new Set([
  TS_CODES.UNKNOWN_NAME,
  TS_CODES.CLASS_MEMBER,
]);

export function refuseTypeParameterMistakes(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const mistakes = typeParameterMistakes(sourceFile);
  if (mistakes.length === 0) return;
  const covered = new Set(
    mistakes.flatMap((m) => [m.at, ...m.also]).map((n) => n.getStart(sourceFile)),
  );
  const kept = diagnostics.filter((d) => !SAID_OF_A_READ.has(d.code) || !covered.has(d.start));
  diagnostics.splice(0, diagnostics.length, ...kept);
  for (const { at, message, code } of mistakes)
    diagnostics.push(makeDiagnostic(sourceFile, at, message, code));
}

function mistakesIn(sourceFile: ts.SourceFile): readonly TypeParameterMistake[] {
  const parameters = typeParametersOf(sourceFile);
  if (parameters.length === 0) return [];
  const reads = new Map<ts.TypeParameterDeclaration, ts.Identifier[]>();
  for (const { parameter, member } of memberReadsOf(sourceFile))
    if (givesNoMembers(parameter)) reads.set(parameter, [...(reads.get(parameter) ?? []), member]);

  const out: TypeParameterMistake[] = [];
  const told = new Set<ts.TypeParameterDeclaration>();
  const dependents = (of: ts.TypeParameterDeclaration): ts.TypeParameterDeclaration[] => {
    const held = new Set([of]);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of parameters)
        if (!held.has(p) && leadsTo(p).some((q) => held.has(q))) grew = !!held.add(p);
    }
    return [...held];
  };
  for (const parameter of parameters) {
    if (told.has(parameter) || !isCircular(parameter)) continue;
    const name = parameter.name.text;
    const around = dependents(parameter);
    around.forEach((p) => told.add(p));
    out.push({
      at: parameter.constraint!,
      also: around.flatMap((p) => [
        ...(p !== parameter && isCircular(p) ? [p.constraint!] : []),
        ...(reads.get(p) ?? []),
      ]),
      code: TS_CODES.UNKNOWN_TYPE,
      message:
        `Type parameter "${name}" extends itself: its constraint, ` +
        `${writtenText(parameter.constraint!)}, leads back to "${name}". ` +
        `Write ${withoutParameters(parameter)}.`,
    });
  }
  for (const [parameter, members] of reads) {
    if (told.has(parameter)) continue;
    const name = parameter.name.text;
    const [first, ...rest] = members;
    const struct = structWith(new Set(members.map((m) => m.text)), parameter);
    const why =
      parameter.constraint === undefined
        ? `"${name}" has no constraint`
        : `The constraint of "${name}", ${writtenText(parameter.constraint)}, gives no members`;
    out.push({
      at: first!,
      also: rest,
      code: TS_CODES.UNKNOWN_NAME,
      message:
        `${why}, so a value of it has no "${first!.text}". ` +
        (struct === undefined
          ? `Write a constraint that has it, as in ${parameterText(parameter, `{ ${first!.text}: f32 }`)}.`
          : `Write ${parameterText(parameter, struct)}.`),
    });
  }
  return out;
}
