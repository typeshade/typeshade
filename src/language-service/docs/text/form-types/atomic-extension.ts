import type { ParamAndResult } from './facts.js';

export type AtomicTextName =
  | 'location'
  | 'pair'
  | 'elementType'
  | 'previous'
  | 'add'
  | 'subtract'
  | 'minimum'
  | 'maximum'
  | 'and'
  | 'or'
  | 'xor'
  | 'exchange'
  | 'loadLocation'
  | 'loaded'
  | 'store'
  | 'expected'
  | 'replacement'
  | 'exchangeResult'
  | 'largerPair'
  | 'smallerPair';

export type AtomicTexts = Readonly<Record<AtomicTextName, string>>;

export interface ExtensionTexts {
  readonly fill: ParamAndResult & {
    readonly type: string;
    readonly length: string;
  };
  readonly slot: string;
  readonly binding: string;
  readonly uniform: { readonly type: string; readonly returns: string };
  readonly storage: {
    readonly type: string;
    readonly access: string;
    readonly returns: string;
  };
  readonly mod: {
    readonly dividendType: string;
    readonly divisorType: string;
    readonly dividend: string;
    readonly scalarDivisor: string;
    readonly scalarResult: string;
    readonly vectorDividend: string;
    readonly vectorDivisor: string;
    vectorResult(type: string): string;
    readonly genericType: string;
    readonly genericDividend: string;
    readonly genericDivisor: string;
    readonly genericResult: string;
  };
  readonly random: ParamAndResult;
  readonly clone: ParamAndResult & { readonly type: string };
  readonly zip: {
    readonly firstElement: string;
    readonly secondElement: string;
    readonly resultElement: string;
    readonly length: string;
    readonly firstArray: string;
    readonly secondArray: string;
    readonly combine: string;
    readonly returns: string;
  };
}
