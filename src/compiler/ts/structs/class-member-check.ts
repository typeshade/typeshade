import type { ClassLikeDeclaration } from 'typescript/ast';
import { memberShapeSentences } from './abstract-checks.js';
import type { CollectionState } from './collection-state.js';
import { classDiag } from './diagnostics.js';

export function checkClassMemberShapes(state: CollectionState, cls: ClassLikeDeclaration): void {
  if (state.checked.has(cls)) return;
  state.checked.add(cls);
  for (const { at, message } of memberShapeSentences(cls)) {
    state.said.add(at);
    state.diagnostics.push(classDiag(state.sourceFile, at, message));
  }
}
