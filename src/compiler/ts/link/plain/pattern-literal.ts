import type { ArrayBindingPattern, BindingName, Node, VariableDeclaration } from 'typescript/ast';
import { isArrayBindingPattern, isIdentifier, isObjectBindingPattern } from 'typescript/ast/is';
import { TS_CODES } from '../../codes.js';
import { functionAround } from '../../lower/closures.js';
import { notAListRefusal, type PatternRefusal } from '../../patterns/element-refusal.js';
import { shapeRefusal } from '../../patterns/pattern-refusal.js';
import { takersOf } from '../../patterns/written-parts.js';
import { patternsOver } from '../patterns-over.js';
import { valueSentence, wholeObjectSentence, type Read } from './sentences.js';
import { listText, objectText, scalarText, structLike } from './shader-text.js';
import { isCompound, type Value } from './values.js';

export interface Reached {
  readonly keys: readonly string[];
  readonly read: Read;
  readonly value: Value;
}

export interface PlacedPart extends Reached {
  readonly text: string;
  readonly object: boolean;
}

export type PatternLiteral =
  | { readonly refusal: PatternRefusal }
  | { readonly decl: VariableDeclaration; readonly pieces: readonly (string | PlacedPart)[] };

type Step = (from: Reached, key: string) => Reached;

const untaken = '0';

class Literal {
  readonly pieces: (string | PlacedPart)[] = [];
  refusal: PatternRefusal | undefined;

  constructor(private readonly step: Step) {}

  write(names: readonly BindingName[], from: Reached): void {
    if (names.every(isObjectBindingPattern)) this.object(names.flatMap(takersOf), from);
    else if (names.every(isArrayBindingPattern)) this.list(names, from);
    else this.whole(names.find(isIdentifier) ?? names[0]!, from);
  }

  private refuse(at: Node, message: string): void {
    this.refusal ??= { at, message, code: TS_CODES.IMPORT };
  }

  private object(takers: ReturnType<typeof takersOf>, from: Reached): void {
    const keys = [...new Set(takers.map((taker) => taker.key))];
    this.pieces.push('{ ');
    for (const [index, key] of keys.entries()) {
      this.pieces.push(`${index === 0 ? '' : ', '}${JSON.stringify(key)}: `);
      const names = takers.filter((taker) => taker.key === key).map((taker) => taker.name);
      this.write(names, this.step(from, key));
    }
    this.pieces.push(' }');
  }

  private list(patterns: readonly ArrayBindingPattern[], from: Reached): void {
    const { value } = from;
    if (!isCompound(value) || value.of !== 'array') {
      if (isCompound(value) && (value.of === 'object' || value.of === 'namespace'))
        this.refusal ??= notAListRefusal(patterns[0]!);
      this.whole(patterns[0]!, from);
      return;
    }
    const length = Math.max(...patterns.map((pattern) => pattern.elements.length));
    const takers = patterns.flatMap(takersOf);
    this.pieces.push('[');
    for (const [index, item] of value.items.slice(0, length).entries()) {
      if (index > 0) this.pieces.push(', ');
      const key = String(index);
      const names = takers.filter((taker) => taker.key === key).map((taker) => taker.name);
      const read = { ...from.read, shown: `${from.read.shown}[${key}]` };
      if (names.length === 0) this.pieces.push(untaken);
      else this.write(names, { keys: [...from.keys, key], read, value: item });
    }
    this.pieces.push(']');
  }

  private whole(at: Node, { keys, read, value }: Reached): void {
    const object = structLike(value);
    if (object !== undefined || (isCompound(value) && value.of === 'array')) {
      const written = object ? objectText(read, object) : listText(read, value);
      if ('refusal' in written) this.refuse(at.parent, written.refusal);
      else {
        const { text } = written;
        this.pieces.push({ keys, read, value, object: object !== undefined, text });
      }
      return;
    }
    const isWhole = isCompound(value) && (value.of === 'object' || value.of === 'namespace');
    const message = isWhole ? wholeObjectSentence(read) : valueSentence(read, value);
    if (message !== undefined) this.refuse(at.parent, message);
    else this.pieces.push(scalarText(value as number | boolean));
  }
}

export function patternLiteral(
  source: Node,
  from: Reached,
  step: Step,
  isByParts: (decl: VariableDeclaration) => boolean,
): PatternLiteral | undefined {
  const over = patternsOver(source);
  if (over === undefined) return undefined;
  const { decl, names } = over;
  if (names.some((name) => shapeRefusal(name) !== undefined)) return { decl, pieces: ['{}'] };
  const literal = new Literal(step);
  literal.write(names, from);
  const { refusal, pieces } = literal;
  if (refusal !== undefined) return { refusal };
  const object = functionAround(source) === undefined ? undefined : structLike(from.value);
  const mayBuildStruct = object !== undefined && 'text' in objectText(from.read, object);
  return mayBuildStruct && !isByParts(decl) ? undefined : { decl, pieces };
}
