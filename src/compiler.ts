export { compile, type CompileOptions, type CompileResult } from './compiler/ts/compile.js';
export { type TsCompilerDiagnostic } from './compiler/ts/source-file.js';
export { reflect } from './core/reflect.js';
export type {
  Reflection,
  ReflectOptions,
  VertexAttr,
  VertexLayout,
  EntryIoField,
  EntryIo,
  EntryInfo,
  OverrideInfo,
  ExternRequirement,
  ResourceKind,
  BindEntry,
  BindGroup,
  Interpolation,
  SamplerPair,
  LayoutKind,
  FieldLayout,
  StructLayout,
  FieldShape,
  ReflectedStruct,
} from './core/reflect.js';
export { packModule, packJson } from './compiler/ts/pack.js';
export type { Pack, PackBinding, PackEntry, PackGlCompute, PackOptions } from './core/manifest.js';
export type { ResourceDeclaration, SamplerState } from './core/sampler-declaration.js';
