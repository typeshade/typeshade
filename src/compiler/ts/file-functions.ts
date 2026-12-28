import type { Expression, Node, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import type { Binding, LoweringScope, THIS_CAPTURE } from './context.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import type { FunctionShape } from './lower/function-types.js';
import type { ClassFunction } from './lower/class-methods/model.js';
import type { CallersObject } from './lower/this-owner.js';
import type { FunctionArgument } from './function-values/made-function.js';

export type Instantiator = (
  name: string,
  node: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope: LoweringScope,
) => FuncDecl | undefined;

export type MemberInstantiator = (
  cf: ClassFunction,
  node: Expression,
  on: Expression | undefined,
  argTypes: readonly (ShaderType | undefined)[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  scope: LoweringScope,
) => { readonly decl: FuncDecl; readonly writes: boolean } | undefined;

export type ArgumentLifter = (
  node: FunctionArgument,
  shape: FunctionShape,
  hint: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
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
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
) => boolean;

export interface FileFunctions {
  readonly refused: Set<string>;
  readonly generics: Set<string>;
  readonly genericAliases: Map<string, string>;
  instantiate: Instantiator | undefined;
  instantiateMember: MemberInstantiator | undefined;
  readonly fnParams: Map<string, ReadonlySet<number>>;
  lift: ArgumentLifter | undefined;
  build: FunctionBuilder | undefined;
  ensure: BodyFiller | undefined;
  readonly declared: Map<FuncDecl, Map<CaptureKey, Binding>>;
  readonly captures: Map<string, readonly CaptureKey[]>;
}

export type CaptureKey = Node | CallersObject | typeof THIS_CAPTURE;
