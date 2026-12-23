import type { Domain, Kind } from './facts.js';

export interface ArgumentFacts {
  readonly kind: Kind;
  readonly domain: Domain;
  readonly sameTypeAs: string | undefined;
  readonly f64: boolean;
  readonly vectorOnly: boolean;
}

export interface ResultFacts {
  readonly kind: Kind;
  readonly domain: Domain;
  readonly first: string;
  readonly f64: boolean;
}

export interface ShapingTexts {
  argument(text: string, facts: ArgumentFacts): string;
  result(text: string, facts: ResultFacts): string;
  sameTypeResult(text: string, first: string): string;
  vectorTypeParameter(names: readonly string[], domain: Domain, f64: boolean): string;
  genericVectorTypeParameter(names: readonly string[], domain: Domain, f64: boolean): string;
  genericTypeParameter(names: readonly string[], domain: Domain, f64: boolean): string;
  scalarTypeParameter(name: string, domain: Domain, f64: boolean): string;
}
