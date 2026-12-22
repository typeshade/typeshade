import { f32, vec2, type ReadonlyNode } from '../../ir/index.js';
import { splitF64 } from './split.js';

export type Word = ReadonlyNode<'f32'>;
export type Pair = ReadonlyNode<'vec2<f32>'>;
export interface Words {
  readonly x: Word;
  readonly y: Word;
}

export const word = (x: number): Word => f32(Math.fround(x));
export const pair = (x: number): Pair => vec2(...splitF64(x));
export const widened = (x: Word): Pair => vec2(x, 0);
