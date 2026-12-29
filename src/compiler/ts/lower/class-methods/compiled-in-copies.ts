import { callerClassForm } from '../../class-names/static-this.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { takesWidthCopies } from '../../implicit-parameters.js';
import { usesOwnTypeParameter } from '../function/typed-copies.js';
import { isFieldFunction, memberFunctionParams } from '../../structs/field-function.js';
import type { MemberFunction } from './model.js';

export const callerClassOf = (method: MemberFunction): ReturnType<typeof callerClassForm> =>
  isStaticMember(method) && !isFieldFunction(method) ? callerClassForm(method) : undefined;

export const isCompiledInCopies = (method: MemberFunction): boolean =>
  memberFunctionParams(method).size > 0 ||
  takesWidthCopies(method) ||
  (usesOwnTypeParameter(method) && callerClassOf(method) === undefined);
