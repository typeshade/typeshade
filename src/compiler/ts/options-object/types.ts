import type { ClassElement, TypeElement, TypeNode } from 'typescript/ast';
import type { OptionName } from '../option-member.js';

export type Bindings = ReadonlyMap<string, TypeNode>;

export const NO_BINDINGS: Bindings = new Map();

export interface OptionMember {
  readonly name: OptionName;
  readonly member: TypeElement | ClassElement;
  readonly type: TypeNode | undefined;
  readonly bindings: Bindings;
}

export type OptionsRefusal =
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'notObject' }
  | { readonly kind: 'undeclared'; readonly name: string }
  | { readonly kind: 'union' }
  | { readonly kind: 'key'; readonly key: string }
  | { readonly kind: 'twice'; readonly key: OptionName }
  | {
      readonly kind: 'conflict';
      readonly key: OptionName;
      readonly first: TypeNode;
      readonly second: TypeNode;
    };

export type OptionsRead =
  | { readonly kind: 'members'; readonly members: readonly OptionMember[] }
  | { readonly kind: 'refused'; readonly refusal: OptionsRefusal };
