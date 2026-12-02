import type ts from 'typescript';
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
  readonly at: ts.Node;
  readonly message: string;
  readonly fnName: string;
}
