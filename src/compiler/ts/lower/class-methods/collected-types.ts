import type { Node } from 'typescript/ast';
import type { MemberFunction } from './model.js';

export interface ClassBody {
  readonly node: MemberFunction;
  readonly declaredIn: string;
  readonly fnName: string;
  readonly member: string;
  readonly accessor?: 'get' | 'set';
  readonly isStatic: boolean;
  readonly isSuper: boolean;
  readonly superMethods: ReadonlyMap<string, string>;
}

export interface MemberCollision {
  readonly at: Node;
  readonly message: string;
  readonly fnName: string;
}
