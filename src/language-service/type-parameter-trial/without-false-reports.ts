import type { Checker } from 'typescript/sync';
import type { TypeshadeDiagnostic } from '../types.js';
import { Candidates, type Candidate } from './candidates.js';
import type { GenericOwner } from './generic-owners.js';
import { NumericMembers } from './numeric-members.js';
import { loweredBodies, runTrials, type TrialProgram } from './run-trials.js';
import { trialFunctionFor, type TrialFunction } from './trial-function.js';

function unusedName(text: string): string {
  let name = 'typeParameterTrial';
  while (text.includes(name)) name += 'X';
  return name;
}

const MOST_BINDINGS_TOGETHER = 256;

function withinTheBound(trials: readonly TrialFunction[]): TrialFunction[] {
  let together = 0;
  return [...trials]
    .sort((a, b) => a.bindings - b.bindings)
    .filter(({ bindings }) => (together += bindings) <= MOST_BINDINGS_TOGETHER);
}

function trialsFor(
  candidates: readonly Candidate[],
  members: NumericMembers,
  text: string,
): TrialFunction[] {
  const owners = new Set<GenericOwner>(candidates.flatMap(({ owners }) => [...owners]));
  const name = unusedName(text);
  return withinTheBound(
    [...owners].flatMap(
      (owner, index) => trialFunctionFor(owner, members, `${name}${String(index)}`) ?? [],
    ),
  );
}

export function withoutFalseArithmeticReports(
  typescript: readonly TypeshadeDiagnostic[],
  checker: Checker,
  program: TrialProgram,
): readonly TypeshadeDiagnostic[] {
  const members = new NumericMembers(checker);
  const reader = new Candidates(program, checker, members);
  const candidates = typescript.flatMap((diagnostic) => reader.of(diagnostic) ?? []);
  const called = loweredBodies(program.analysis, program.fileName);
  const uncalled = candidates.filter(({ body }) => !called.has(body));
  const trials = trialsFor(uncalled, members, program.sourceFile.text);
  const { accepted, bodies } = runTrials(program, trials);
  const isFalse = ({ owners, body }: Candidate): boolean =>
    called.has(body) || (bodies.has(body) && owners.every((owner) => accepted.has(owner)));
  const dropped = new Set(candidates.filter(isFalse).map(({ diagnostic }) => diagnostic));
  return typescript.filter((diagnostic) => !dropped.has(diagnostic));
}
