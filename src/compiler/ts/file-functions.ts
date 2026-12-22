import { isThisOwner, thisOwnerOf } from './lower/closures.js';
import type ts from 'typescript';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { Binding, LoweringScope, THIS_CAPTURE } from './context.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import type { FunctionShape } from './lower/function-types.js';
import type { ClassFunction } from './lower/class-methods/model.js';

export type Instantiator = (
  name: string,
  node: ts.CallExpression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope: LoweringScope,
) => FuncDecl | undefined;

export type MemberInstantiator = (
  cf: ClassFunction,
  node: ts.CallExpression | ts.NewExpression,
  on: ts.Expression | undefined,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope: LoweringScope,
) => { readonly decl: FuncDecl; readonly writes: boolean } | undefined;

export type ArgumentLifter = (
  node: ts.ArrowFunction | ts.FunctionExpression,
  shape: FunctionShape,
  hint: string,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
) => FuncDecl | undefined;

export type FunctionBuilder = (
  key: string,
  base: string,
  shown: string,
  captures: readonly CaptureKey[],
  build: (name: string) => FuncDecl,
) => FuncDecl;

export type BodyFiller = (
  decl: FuncDecl,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
) => boolean;

export interface FileFunctions {
  readonly refused: Set<string>;
  readonly generics: Set<string>;
  instantiate: Instantiator | undefined;
  instantiateMember: MemberInstantiator | undefined;
  readonly fnParams: Map<string, ReadonlySet<number>>;
  lift: ArgumentLifter | undefined;
  build: FunctionBuilder | undefined;
  ensure: BodyFiller | undefined;
  readonly declared: Map<FuncDecl, Map<CaptureKey, Binding>>;
  readonly captures: Map<string, readonly CaptureKey[]>;
}

export type CaptureKey = ts.Node | typeof THIS_CAPTURE;

const thisOwners = new WeakMap<FileFunctions, Map<string, ts.Node>>();

export const thisOwnerOfCaptures = (file: FileFunctions, fn: string): ts.Node | undefined =>
  thisOwners.get(file)?.get(fn);

export function noteThisOwner(file: FileFunctions, fn: string, at: ts.Node | undefined): void {
  const owner = thisOwnerOf(at);
  if (owner === undefined) return;
  const mine = thisOwners.get(file) ?? new Map<string, ts.Node>();
  thisOwners.set(file, mine.set(fn, owner));
}

export function noteCaptures(
  file: FileFunctions,
  fn: string,
  keys: readonly CaptureKey[],
  scope: LoweringScope,
): void {
  if (keys.length === 0) return;
  file.captures.set(fn, keys);
  noteThisOwner(file, fn, scope.ownerNode());
}

export function copyCaptures(file: FileFunctions, from: string, to: string): void {
  const keys = file.captures.get(from);
  if (keys === undefined) return;
  file.captures.set(to, keys);
  noteThisOwner(file, to, thisOwnerOfCaptures(file, from));
}

export function builtFor(
  scope: LoweringScope,
  file: FileFunctions,
  fn: FuncDecl | undefined,
): FuncDecl | undefined {
  if (fn !== undefined && thisOwnerOfCaptures(file, fn.name) === undefined)
    if (file.captures.get(fn.name)?.includes('this') === true)
      noteThisOwner(file, fn.name, scope.ownerNode());
  return fn;
}

export function keysBeside(
  scope: LoweringScope,
  fn: string,
  ownThis: ts.Node | undefined,
): readonly CaptureKey[] {
  const keys = scope.capturesOf(fn);
  const caller = callersThis(scope);
  return caller === undefined || caller === ownThis
    ? keys
    : keys.map((k) => (k === 'this' ? caller : k));
}

export const callersThis = (scope: LoweringScope): ts.Node | undefined =>
  thisOwnerOf(scope.ownerNode());

export const callersKey = (scope: LoweringScope, key: CaptureKey): CaptureKey =>
  key === 'this' ? (callersThis(scope) ?? key) : key;

export function thisKey(scope: LoweringScope, owner: ts.Node | undefined): CaptureKey {
  if (owner === undefined) return 'this';
  if (scope.bindingOfDeclaration(owner) !== undefined) return owner;
  const caller = callersThis(scope);
  return caller === undefined || caller === owner ? 'this' : owner;
}

export function capturesIn(
  scope: LoweringScope,
  fn: string,
  file: FileFunctions,
): readonly CaptureKey[] {
  const keys = file.captures.get(fn) ?? [];
  return keys.map((k) => {
    if (k === 'this') return thisKey(scope, thisOwnerOfCaptures(file, fn));
    return isThisOwner(k) && k === thisOwnerOf(scope.ownerNode()) ? 'this' : k;
  });
}
