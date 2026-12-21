import type { Signature } from 'typescript/sync';
import type { SignatureCandidate } from './candidate-labels.js';

function acceptsArgumentCount(candidate: SignatureCandidate, count: number): boolean {
  const { parameters } = candidate;
  const required = parameters.findIndex((parameter) => parameter.optional || parameter.rest);
  const minimum = required === -1 ? parameters.length : required;
  return (
    count >= minimum &&
    (count <= parameters.length || parameters.some((parameter) => parameter.rest))
  );
}

function holdsArgumentCount(candidate: SignatureCandidate, count: number): boolean {
  return candidate.parameters.length >= count || candidate.parameters.some((p) => p.rest);
}

function indexOfMostParameters(candidates: readonly SignatureCandidate[]): number {
  return candidates.reduce(
    (best, candidate, index) =>
      candidate.parameters.length > candidates[best]!.parameters.length ? index : best,
    0,
  );
}

export function activeSignatureIndex(
  candidates: readonly SignatureCandidate[],
  resolved: Signature,
  argumentCount: number,
): number {
  const resolvedIndex = candidates.findIndex((candidate) => candidate.signature.id === resolved.id);
  const resolvedCandidate = candidates[resolvedIndex];
  if (resolvedCandidate !== undefined && acceptsArgumentCount(resolvedCandidate, argumentCount)) {
    return resolvedIndex;
  }
  const holding = candidates.findIndex((candidate) => holdsArgumentCount(candidate, argumentCount));
  return holding !== -1 ? holding : indexOfMostParameters(candidates);
}
