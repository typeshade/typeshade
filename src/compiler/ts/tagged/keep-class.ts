import type ts from 'typescript';
import { equivalentMethods } from '../class-upcasts.js';
import type { LoweringScope } from '../context.js';
import { tagEligible } from './eligible.js';
import { hierarchyOf } from './hierarchy.js';
import { wantTag } from './state.js';

export function keepClassOf(cls: string, sourceFile: ts.SourceFile, scope: LoweringScope): void {
  const below = hierarchyOf(cls, scope.classOrigins()).slice(1);
  if (below.every((sub) => equivalentMethods(cls, sub, scope))) return;
  if (tagEligible(cls, scope)) wantTag(sourceFile, cls);
}
