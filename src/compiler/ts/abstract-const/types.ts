import type { ts } from '../api/index.js';

export interface IntegerRead {
  readonly type: 'i32' | 'u32';
  readonly node: ts.Node;
}

export interface AbstractConst {
  readonly name: string;
  readonly value: number;
  readonly integerWritten: boolean;
  readonly keyword: 'const' | 'static' | 'let' | '' | 'function';
  readonly nameNode: ts.Node;
  readonly written: string;
  readonly sources: readonly AbstractConst[];
  readonly integerReads: IntegerRead[];
  readonly openCounter?: true;
}

export interface Origin {
  readonly reaches: readonly AbstractConst[];
  readonly float: boolean;
}

export interface Carried extends Origin {
  readonly variable?: {
    readonly keyword: 'let' | 'const' | 'static' | '';
    readonly name: string;
    readonly init: string;
    readonly type: string;
  };
}
