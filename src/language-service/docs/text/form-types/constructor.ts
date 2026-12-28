import type { Element, Lanes } from './facts.js';

export type CastTarget = 'f32' | 'i32' | 'u32' | 'f64';

export type ScalarArgument =
  | { readonly kind: 'element'; readonly element: Element }
  | { readonly kind: 'boolForTypeParameter' }
  | { readonly kind: 'typeParameter' };

export type ResultVector =
  | { readonly kind: 'ofTypeParameter'; readonly lanes: Lanes }
  | { readonly kind: 'named'; readonly type: string };

export interface ScalarConstructorTexts {
  zero(target: CastTarget): string;
  castParam(target: CastTarget): string;
  readonly castResult: Readonly<Record<CastTarget, string>>;
  readonly boolZero: string;
  readonly boolParam: string;
  readonly boolResult: string;
}

export interface MatrixConstructorTexts {
  readonly elementType: string;
  zero(type: string): string;
  column(index: number, type: string): string;
  fromColumns(type: string, names: readonly string[]): string;
  component(column: string, row: string, isGeneric: boolean): string;
  fromComponents(type: string, first: string, last: string): string;
  copyParam(type: string): string;
  readonly copyResult: string;
  truncateParam(type: string, columns: number, rows: number): string;
  truncateResult(type: string): string;
}

export interface VectorConstructorTexts {
  zero(result: ResultVector, value: 'zero' | 'false'): string;
  madeOf(result: ResultVector, names: readonly string[]): string;
  splat(result: ResultVector): string;
  copies(result: ResultVector): string;
  readonly copyResult: string;
  converted(result: ResultVector, target: Element): string;
  fromScalar(components: string, argument: ScalarArgument): string;
  fromVector(components: string, type: string): string;
  everyComponent(argument: ScalarArgument): string;
  copyParam(type: string): string;
  convertParam(type: string, from: Element, to: Element): string;
  convertToF32Param(type: string, otherType: string): string;
  readonly leftOutType: string;
  readonly boolResultType: string;
  resultElementType(admitted: readonly Element[]): string;
}

export interface ConstructorTexts {
  readonly scalar: ScalarConstructorTexts;
  readonly matrix: MatrixConstructorTexts;
  readonly vector: VectorConstructorTexts;
}
