# typeshade — public API surface

GENERATED FILE — do not hand-edit. Re-bake with `bun run bake:api-surface` and commit the diff.

Every symbol a consumer can import, per `package.json` `exports` subpath, followed by one
line of shape per definition. `src/api-surface.test.ts` fails when this file and
the tree disagree, so a public-surface change cannot land without appearing in a diff —
which is what the changelog, filing one entry per commit SUBJECT, cannot show (X-GIS #1842).

This is not a version. A mirror consumer pins a SHA (X-GIS #1681), and `git diff` over two SHAs
of this file is the exact list of what changed for them.

## `.` — 287 exports

```
accuracyOf
AddressSpace
ALL_CAPABILITIES
ALL_STORAGE_TEXTURE_FORMATS
ArithArg
ArrayElemKey
ATOMIC_INTRINSICS
autoVars
AxisValues
Backend
BARRIER_INTRINSICS
barrierOutsideDispatch
BindEntry
BindGroup
BindingDecl
BinOp
buildInfo
buildRegistry
BuildRegistryOptions
BuiltRegistry
callDevice
Capabilities
Capability
capabilityMatrix
CapabilityRow
CapProfile
CapSupport
CapSupportKind
ChunkRate
ClassifiedSemanticDiff
CmpArg
CmpOp
compile
compileModule
compileModuleJs
CompileOptions
CompileResult
compileTsSource
CompileTsSourceOptions
CompileTsSourceResult
composeModule
ComposeOptions
configure
CONSOLE_METHODS
ConsoleEvent
ConsoleLog
ConsoleMethod
ConsoleSink
ConsoleSite
ConstDecl
ConstExprDecl
ConstHandle
CpuModule
CpuPrecision
CpuStruct
CpuValue
createDevice
cse
DeclarableCapability
decodeConsole
DERIVATIVE_INTRINSICS
DeterminismAccuracy
DeterminismEntry
DeterminismKind
determinismReport
Device
DeviceInfo
DeviceOptions
DeviceReport
DeviceStatistics
Diagnostic
DiagnosticDirective
DispatchReport
ElemKey
emitBinding
emitConst
emitExpr
emitFragment
EmitFragment
emitFunc
emitFuncs
emitFuncsCsed
emitGlslFragment
emitGlslModule
emitGlslStages
emitIdentity
EmitIdentityInput
emitModule
emitModuleAt
EmitOptions
EmitPlugin
emitStruct
EmitTarget
EntryInfo
EntryIo
EntryIoField
EntryParam
EntryReach
EnumU32
ExplainedDiffEntry
Expr
ExternFn
ExternFnDecl
ExternRequirement
ExternVarDecl
ExternVarHandle
f32Lit
FieldLayout
FieldShape
FieldSpec
findUseTypeshadeDirective
FixedTypeBuiltinName
Float64Key
FloatKey
FnHandle
FnParamSpec
FP64_GUARD_NAME
Fp64Flavor
Fp64FlavorSignals
fp64Guard
Fp64GuardHandle
fp64Lower
Fp64LowerOptions
FragmentDeclares
FuncDecl
FuseReport
GlLinker
GlslEmitOptions
glslEs300Backend
grad
gradCheck
GradCheckOptions
GradCheckResult
GradOptions
GradResult
GuardDefines
HandleArray
hasUseTypeshadeDirective
hostDeterminism
HostDeterminismEntry
hostFeaturesFor
Interpolation
IntKey
intLit
INTRINSIC_BINDING_REFS
INTRINSIC_HELPERS
intrinsicNeedsAtomArgs
INTRINSICS
IntrinsicTarget
IoStruct
isAppleGpu
isAtomicIntrinsic
isBarrierIntrinsic
isConsoleMethod
isF64
isKnownIntrinsic
isMat
isMat64
isScalar
isSemanticallyEqual
isTypeshadeSource
isVec
isVec64
KeyOf
LayoutKind
linkVariants
LogOp
lowerComputeToFragment
lowerModule
lowerWgsl
mergeReports
ModuleDecl
ModuleParts
ModuleVarDecl
NodeLike
NonComposite
OptLevel
ORACLE_BUILTIN_NAMES
ORACLE_GPU_STUB_NAMES
OverrideDecl
OverrideHandle
OverrideInfo
Pack
PackBinding
PACKED_4X8_IDS
PACKED_4X8_LANGUAGE_FEATURE
PackEntry
PackGlCompute
packJson
packModule
PackOptions
ParamSpec
PlainStruct
PORTABLE_INTRINSICS
PRE_EMIT_INTRINSICS
RawPayload
RawStmt
reachFrom
READ_WRITE_STORAGE_FORMATS
recommendFp64Flavor
reflect
ReflectedStruct
Reflection
ReflectOptions
RegistryEntry
renameVarrefsInFunc
Resource
ResourceDeclaration
ResourceKind
rewriteExprsInFunc
SamplerPair
SamplerState
Scalar
ScalarCastSource
ScalarKey
selectGuardedArm
SemanticAspect
semanticDiff
SemanticDiff
SemanticDiffBucket
SemanticDiffOptions
ShaderDslError
ShaderType
SourceSpan
sourceSpanOf
spellIntrinsic
splitF64
stageOf
Stmt
StorageBuffer
storageFormatFeature
StorageTextureAccess
StorageTextureFormat
StructDecl
StructField
StructLayout
SUBGROUP_FOLDS
SUBGROUP_INTRINSICS
SUBGROUP_LANE_READS
SwizzleKey
TexelKey
TEXTURE_GATHER_IDS
TextureElem
TextureLoad2dKey
TextureLoadArrayKey
TsCompilerDiagnostic
TypeArray
typeEq
typeKey
typeLayout
TypeShadeBuildInfo
TypeshadeCompletionItem
TypeshadeDiagnostic
TypeShadeError
TypeshadeHover
TypeshadeLanguageService
TypeshadeLanguageServiceOptions
TypeshadePosition
TypeshadeRange
TypeshadeTextSpan
UniformStruct
UnsupportedFeatureError
USE_TYPESHADE
UsesHandle
validate
validateVariantsWgsl
ValidationError
Variant
variantFamily
VariantFamily
VariantFamilySpec
VariantLinkResult
VariantWgslResult
VertexAttr
VertexLayout
wgslBackend
WgslBuiltinName
WgslCompiled
wgslLayout
WgslMessage
wgslType
WgslValidator
WorkgroupCount
WorkgroupShape
workgroupShapeOf
workgroupSizeOf
WRITE_ONLY_STORAGE_FORMATS
```

## `./compute` — 6 exports

```
ComputeBackend
ComputeRunner
ComputeRunnerOptions
createComputeRunner
GpuDeviceLike
RejectedBackend
```

## `./dev` — 37 exports

```
assertCaps
checkSingleExit
CODES
constFold
countOps
DEFAULT_PASSES
diagnose
DiagnoseOptions
DiagnosticReport
dslError
emitModuleWithReflection
EmitProfile
emitSize
EmitSize
ErrorCode
ErrorCodeDef
fixpoint
formatDiagnostics
formatLoc
formatReport
isSourceTracing
LintConfig
lintModule
LintSummary
lowerForBackend
OpCount
optimize
optimizerReport
OptimizerReport
PassTiming
profileEmit
requiredCaps
setSourceTracing
Severity
SourceLoc
StageTiming
summarize
```

## `./debug` — 25 exports

```
CompiledWatch
compileWatch
CpuPrecision
CpuStruct
CpuValue
createValueFormatter
DEBUG_LAUNCH_SCHEMA
DebugBreakpoint
DebugConfigError
DebugInputs
DebugInvocation
DebugLaunchConfig
DebugPause
DebugSession
DebugSessionOptions
DebugStackFrame
DebugWatchError
DebugWatchValue
formatCpuValue
resolveBindings
resolveInvocation
SourceSpan
sourceSpanOf
startDebugSession
startDebugSessionFromConfig
```

## `./emit` — 1 exports

```
repack
```

## `./fuse` — 3 exports

```
fuse
FuseReport
FuseScope
```

## `./emit-prod` — 19 exports

```
aliasShaderTypes
aliasTypes
DecodedName
decodeShaderLog
EmitOptions
EmitPlugin
inline
InlineDecision
InlineOpaque
invertRenames
mangle
mangleModule
MangleResult
minify
MinifyOptions
minifyShaderText
obfuscate
prune
pruneRedundantPrototypes
```

## `./vite` — 4 exports

```
typeshade
TypeshadeTiers
TypeshadeViteOptions
TypeshadeVitePlugin
```

## `./wasm` — 1 exports

```
initCompiler
```

## `./runtime` — 91 exports

```
array
Bindings
BindingsOf
bool
Buffer
buildInfo
callDevice
ChunkRate
CompareFunction
ComputePipeline
configure
createDevice
DepthAttachment
Device
DeviceInfo
DeviceOptions
DeviceReport
DeviceStatistics
f32
f64
Fp64FlavorSignals
Frame
FuseReport
Geometry
i32
isAppleGpu
LoadOptions
mat2
mat2x2
mat2x2f
mat2x3
mat2x3f
mat2x4
mat2x4f
mat3
mat3x2
mat3x2f
mat3x3
mat3x3f
mat3x4
mat3x4f
mat4
mat4x2
mat4x2f
mat4x3
mat4x3f
mat4x4
mat4x4f
mergeReports
Pack
PassTargets
Program
recommendFp64Flavor
RenderPass
RenderPipeline
RenderState
Sampler
SamplerOptions
StencilFaceState
StencilOperation
StencilState
texture
Texture
TextureOptions
TextureView
TypeShadeBuildInfo
u32
uniform
Uniform
vec2
vec2b
vec2d
vec2f
vec2f64
vec2i
vec2u
vec3
vec3b
vec3d
vec3f
vec3f64
vec3i
vec3u
vec4
vec4b
vec4d
vec4f
vec4f64
vec4i
vec4u
zeros
```

## `./compiler` — 33 exports

```
BindEntry
BindGroup
compile
CompileOptions
CompileResult
EntryInfo
EntryIo
EntryIoField
ExternRequirement
FieldLayout
FieldShape
Interpolation
LayoutKind
OverrideInfo
Pack
PackBinding
PackEntry
PackGlCompute
packJson
packModule
PackOptions
reflect
ReflectedStruct
Reflection
ReflectOptions
ResourceDeclaration
ResourceKind
SamplerPair
SamplerState
StructLayout
TsCompilerDiagnostic
VertexAttr
VertexLayout
```

## `./core/ir` — 292 exports

```
abs
acos
acosh
add
AddressSpace
ALL_CAPABILITIES
ALL_STORAGE_TEXTURE_FORMATS
ArithArg
ArrayElemKey
arrayLit
arrayOf
arrayT
asin
asinh
ASSEMBLED_AS
atan
atan2
atanh
atomicI32T
atomicU32T
BindingDecl
bindingRef
BinOp
bitcastF32
bitcastU32
bool
boolT
Break
Builder
builtin
Call
Capability
CAS_RESULT_STRUCTS
casResultT
ceil
clamp
CmpArg
CmpOp
condExpr
constDecl
ConstDecl
constExpr
ConstExprDecl
ConstHandle
constRef
construct
Continue
cos
cosh
cross
DeclarableCapability
degrees
DiagnosticDirective
Discard
distance
div
dot
dpdx
dpdy
ElemKey
EntryParam
enumU32
EnumU32
exp
exp2
Expr
externFn
ExternFn
ExternFnDecl
externRef
externVar
ExternVarDecl
ExternVarHandle
f32
f32T
f64
f64FromParts
f64GuardOne
f64Parts
f64T
FieldSpec
FixedTypeBuiltinName
Float64Key
FloatKey
floor
fma
fn
FnHandle
FnParamSpec
fract
FuncDecl
fwidth
HandleArray
hostBlock
hostUniform
i32
i32T
If
IfChain
ifExpr
insideRange
installStmtSink
IntKey
inverseSqrt
ioStruct
IoStruct
isF64
isMat
isMat64
isNodeValue
isScalar
isVec
isVec64
KeyOf
length
Let
lift
location
log
log2
LogOp
Loop
madd
mat2f64
mat2f64T
mat3f64
mat3f64T
mat4f64
mat4f64T
mat4x4fT
matchEnum
matchExpr
matT
max
member
min
mix
mod
module
ModuleDecl
ModuleParts
ModuleVarDecl
mul
mulMat64
Node
NODE_BRAND
NodeLike
NonComposite
normalize
optBarrier
outsideRange
overrideConst
OverrideDecl
OverrideHandle
overrideRef
pack2x16float
pack2x16snorm
pack2x16unorm
pack4x8unorm
param
ParamSpec
PlainStruct
pow
radians
RawPayload
rawStmt
RawStmt
READ_WRITE_STORAGE_FORMATS
ReadonlyNode
reduce
resource
Resource
Return
ReturnIf
round
samplerComparisonT
samplerT
saturate
Scalar
ScalarCastSource
ScalarKey
select
ShaderType
sign
sin
sinh
smoothstep
SourceSpan
sourceSpanOf
sqrt
stageOf
step
Stmt
storageBuffer
StorageBuffer
storageFormatFeature
storageTexel
StorageTextureAccess
StorageTextureFormat
storageTextureLayoutAccess
structDecl
StructDecl
StructField
structT
sub
Switch
SwitchChain
SwizzleKey
tan
tanh
TexelKey
texture1dfT
texture2dArrayfT
texture2dArrayiT
texture2dArrayuT
texture2dfT
texture2diT
texture2dMsfT
texture2duT
texture3dfT
textureCubeArrayfT
textureCubefT
textureDepth2dArrayT
textureDepth2dT
textureDepthCubeArrayT
textureDepthCubeT
textureDepthMultisampled2dT
textureDimensions
TextureElem
textureLoad
TextureLoad2dKey
TextureLoadArrayKey
textureNumLayers
textureSample
textureSampleLevel
toF32
toF64
toI32
toU32
transformMat4
transformMat64
transpose64
trunc
TypeArray
typeEq
typeKey
u32
u32T
uniformStruct
UniformStruct
unpack2x16float
unpack2x16snorm
unpack2x16unorm
unpack4x8unorm
UsesHandle
Var
vec2
vec2bT
vec2f64
vec2f64T
vec2fT
vec2i
vec2iT
vec2u
vec2uT
vec3
vec3bT
vec3f64
vec3f64T
vec3fT
vec3i
vec3iT
vec3u
vec3uT
vec4
vec4bT
vec4f64
vec4f64T
vec4fT
vec4i
vec4iT
vec4u
vec4uT
voidT
WGSL_BUILTIN_NAMES
WGSL_BUILTIN_TYPES
WgslBuiltinName
when
WorkgroupShape
workgroupShapeOf
workgroupSizeOf
WRITE_ONLY_STORAGE_FORMATS
```

## `./language-service` — 50 exports

```
AMBIENT_LIB_FILE_TEXT
AMBIENT_LIB_URI
ATTRIBUTE_DOCS
ATTRIBUTE_NAMES
BUILTIN_DOCS
CheckDiagnostic
CheckDocument
checkDocuments
checkOpenDocument
CheckOptions
CheckReport
CONSTANT_DOCS
createTypeshadeLanguageService
DocumentSync
FOREIGN_NAMES
ForeignName
foreignNameRemedy
FUNCTION_DOCS
HostExport
hostFace
HostFace
HostFaceOptions
MATH_MEMBER_DOCS
offsetAt
positionAt
rangeForSpan
SHADE_DTS
spanForRange
SyncHost
TYPE_DOCS
TypeshadeCompiledOutput
TypeshadeCompletionItem
TypeshadeCompletionKind
TypeshadeDiagnostic
TypeshadeDocumentSymbol
TypeshadeHover
TypeshadeLanguageService
TypeshadeLanguageServiceHost
TypeshadeLocation
TypeshadePosition
TypeshadeRange
TypeshadeSemanticToken
TypeshadeSemanticTokenModifier
TypeshadeSemanticTokenType
TypeshadeSeverity
TypeshadeSignatureHelp
TypeshadeSymbolKind
TypeshadeTextEdit
TypeshadeTextSpan
WGSL_BUILTIN_NAMES
```

## `./algorithms` — 41 exports

```
abs
add
argMaxAxis
argMinAxis
ceil
clip
compact
copy
cos
div
exclusiveScan
exp
expm1
fill
floor
histogram
inclusiveScan
log
log1p
max
maxAxis
meanAxis
min
minAxis
mul
neg
prodAxis
relu
round
rsqrt
scale
sequence
sigmoid
sign
sin
sqrt
sub
sum
sumAxis
tan
tanh
```

## `./random` — 6 exports

```
fillUniform
fillWords
generator
hash32
uniform
xorshift32
```

## Shapes — 755 definitions

```
src/algorithms/index.ts#abs  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#add  const  { (out: Float32Array, a: Float32Array, b: Float32Array): Promise<void>; (out: Buffer<f32>, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#argMaxAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#argMinAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#ceil  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#clip  const  { (out: Float32Array, x: Float32Array, lo: f32, hi: f32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, lo: Buffer<f32> | f32, hi: Buffer<f32> | f32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, lo: Buffer<f32> | f32, hi: Buffer<f32> | f32): Promise<void>; }
src/algorithms/index.ts#compact  const  { (out: Float32Array, x: Float32Array, flags: Uint32Array, offsets: Uint32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, flags: Buffer<u32> | Uint32Array, offsets: Buffer<u32> | Uint32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, flags: Buffer<u32> | Uint32Array, offsets: Buffer<u32> | Uint32Array): Promise<void>; }
src/algorithms/index.ts#copy  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#cos  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#div  const  { (out: Float32Array, a: Float32Array, b: Float32Array): Promise<void>; (out: Buffer<f32>, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#exclusiveScan  const  { (out: Uint32Array, x: Uint32Array, sums: Uint32Array): Promise<void>; (out: Buffer<u32>, x: Buffer<u32> | Uint32Array, sums: Buffer<u32>): void; (out: Buffer<u32> | Uint32Array, x: Buffer<u32> | Uint32Array, sums: Buffer<u32> | Uint32Array): Promise<void>; }
src/algorithms/index.ts#exp  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#expm1  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#fill  const  { (out: Float32Array, value: f32): Promise<void>; (out: Buffer<f32>, value: Buffer<f32> | f32): void; (out: Buffer<f32> | Float32Array, value: Buffer<f32> | f32): Promise<void>; }
src/algorithms/index.ts#floor  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#histogram  const  { (bins: Uint32Array, x: Float32Array, lo: f32, hi: f32): Promise<void>; (bins: Buffer<u32>, x: Buffer<f32> | Float32Array, lo: Buffer<f32> | f32, hi: Buffer<f32> | f32): void; (bins: Buffer<u32> | Uint32Array, x: Buffer<f32> | Float32Array, lo: Buffer<f32> | f32, hi: Buffer<f32> | f32): Promise<void>; }
src/algorithms/index.ts#inclusiveScan  const  { (out: Uint32Array, x: Uint32Array, sums: Uint32Array): Promise<void>; (out: Buffer<u32>, x: Buffer<u32> | Uint32Array, sums: Buffer<u32>): void; (out: Buffer<u32> | Uint32Array, x: Buffer<u32> | Uint32Array, sums: Buffer<u32> | Uint32Array): Promise<void>; }
src/algorithms/index.ts#log  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#log1p  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#max  const  { (x: Float32Array): Promise<f32>; (x: Buffer<f32> | Float32Array): Buffer<f32>; }
src/algorithms/index.ts#maxAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#meanAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#min  const  { (x: Float32Array): Promise<f32>; (x: Buffer<f32> | Float32Array): Buffer<f32>; }
src/algorithms/index.ts#minAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#mul  const  { (out: Float32Array, a: Float32Array, b: Float32Array): Promise<void>; (out: Buffer<f32>, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#neg  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#prodAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#relu  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#round  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#rsqrt  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#scale  const  { (out: Float32Array, x: Float32Array, k: f32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, k: Buffer<f32> | f32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, k: Buffer<f32> | f32): Promise<void>; }
src/algorithms/index.ts#sequence  const  { (out: Float32Array, start: f32, step: f32): Promise<void>; (out: Buffer<f32>, start: Buffer<f32> | f32, step: Buffer<f32> | f32): void; (out: Buffer<f32> | Float32Array, start: Buffer<f32> | f32, step: Buffer<f32> | f32): Promise<void>; }
src/algorithms/index.ts#sigmoid  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#sign  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#sin  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#sqrt  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#sub  const  { (out: Float32Array, a: Float32Array, b: Float32Array): Promise<void>; (out: Buffer<f32>, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, a: Buffer<f32> | Float32Array, b: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#sum  const  { (x: Float32Array): Promise<f32>; (x: Buffer<f32> | Float32Array): Buffer<f32>; }
src/algorithms/index.ts#sumAxis  const  { (out: Float32Array, x: Float32Array, axis: u32, inner: u32): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array, axis: Buffer<u32> | u32, inner: Buffer<u32> | u32): Promise<void>; }
src/algorithms/index.ts#tan  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/algorithms/index.ts#tanh  const  { (out: Float32Array, x: Float32Array): Promise<void>; (out: Buffer<f32>, x: Buffer<f32> | Float32Array): void; (out: Buffer<f32> | Float32Array, x: Buffer<f32> | Float32Array): Promise<void>; }
src/compiler/ts/compile.ts#CompileOptions  interface  { atomicFallback?: boolean; console?: "cpu" | "gpu"; consoleSink?: ConsoleSink; deprecations?: boolean; externs?: Readonly<Record<string, number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)>>; fileName?: string; readDocument?: (fileName: string) => string; resolveImport?: (fromFile: string, specifier: string) => string; resources?: Readonly<Record<string, ResourceDeclaration>> }
src/compiler/ts/compile.ts#CompileResult  interface  { console?: ConsoleLog; determinism: readonly DeterminismEntry[]; diagnostics: readonly TsCompilerDiagnostic[]; eval: (name: string, args?: readonly unknown[]) => unknown; glsl?: { readonly vertex: string; readonly fragment: string; readonly library?: string; }; module: ModuleDecl; wgsl?: string }
src/compiler/ts/compile.ts#compile  function  (source: string, options?: CompileOptions) => CompileResult
src/compiler/ts/diagnostic.ts#TsCompilerDiagnostic  interface  { category: "error" | "message" | "warning"; character: number; code?: string; endCharacter: number; endLine: number; fileName: string; length: number; line: number; message: string; start: number }
src/compiler/ts/directive-statement.ts#USE_TYPESHADE  const  "use typeshade"
src/compiler/ts/directive.ts#findUseTypeshadeDirective  function  (text: string) => TextSpan
src/compiler/ts/directive.ts#hasUseTypeshadeDirective  function  (text: string) => boolean
src/compiler/ts/foreign-names.ts#FOREIGN_NAMES  const  Readonly<Record<string, ForeignName>>
src/compiler/ts/foreign-names.ts#ForeignName  interface  { from: "GLSL and HLSL" | "GLSL" | "HLSL"; io?: "either" | "input" | "output"; kind: "address space" | "attribute" | "builtin" | "function" | "operator" | "statement" | "type"; name?: string; note?: string }
src/compiler/ts/foreign-names.ts#foreignNameRemedy  function  (name: string) => string
src/compiler/ts/host-face-contracts.ts#HostExport  type  { readonly kind: "function"; readonly name: string; readonly fn: string; readonly params: readonly { readonly name: string; readonly type: HostType; }[]; readonly result: HostType; } | { readonly kind: "const"; readonly name: string; readonly const: string; readonly type: HostType; } | { readonly kind: "enum"; readonly name: string; readonly members: readonly (readonly [string, number])[]; } | { readonly kind: "struct"; readonly name: string; readonly type: { readonly k: "struct"; readonly f: readonly (readonly [string, HostType])[]; readonly s: string; } & { k: "struct"; }; } | { readonly kind: "compute"; readonly name: string; readonly entry: Omit<ComputeEntry, "log" | "wgsl">; readonly bindingsType: string; readonly queuedType?: string; readonly waitingType?: string; } | { readonly kind: "fragment"; readonly name: string; readonly entry: Omit<FragmentEntry, "log" | "wgsl">; readonly bindingsType: string; } | { readonly kind: "kernel"; readonly name: string; readonly face: KernelFace; readonly ranges: readonly FuncDecl[]; } | { readonly kind: "resource"; readonly name: string; readonly cls: string; readonly length?: number; } | { readonly kind: "never"; readonly name: string; readonly reason: string; readonly typeOnly?: true; }
src/compiler/ts/host-face.ts#hostFace  function  (source: string, options: HostFaceOptions) => HostFace
src/compiler/ts/host-face/contracts.ts#HostFace  interface  { code?: string; cpu?: string; diagnostics: readonly TsCompilerDiagnostic[]; exports?: readonly HostExport[]; files: readonly string[]; gl?: string; load?: string; loadGl?: string; view?: string }
src/compiler/ts/host-face/contracts.ts#HostFaceOptions  interface  { compact?: boolean; console?: "gpu" | "never"; cpuModule?: string; fileName: string; fuse?: boolean; glModule?: string; ir?: boolean; loadGlModule?: string; loadModule?: string; origin?: string; readDocument?: (fileName: string) => string; resolveImport?: (fromFile: string, specifier: string) => string; runtime?: string; tiers?: TypeshadeTiers }
src/compiler/ts/host-face/tiers.ts#TypeshadeTiers  type  readonly ["webgpu", "webgl2", "cpu", "wasm"] | readonly ["webgpu", "webgl2", "cpu"] | readonly ["webgpu", "webgl2"]
src/compiler/ts/pack.ts#packJson  function  (m: ModuleDecl) => string
src/compiler/ts/pack.ts#packModule  function  (m: ModuleDecl, options?: PackOptions) => Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>
src/compiler/ts/source-file.ts#CompileTsSourceOptions  interface  { checkReservedNames?: boolean; deprecations?: boolean; emit?: boolean; fileName?: string; readDocument?: (fileName: string) => string; requireDirective?: boolean; resolveImport?: (fromFile: string, specifier: string) => string }
src/compiler/ts/source-file.ts#CompileTsSourceResult  interface  { bindings: readonly BindingDecl[]; consts: readonly ConstDecl[]; diagnostics: readonly TsCompilerDiagnostic[]; enables: readonly DeclarableCapability[]; expressions: readonly LoweredExpression[]; externs?: readonly (ExternFnDecl | ExternVarDecl)[]; funcs: readonly FuncDecl[]; hasDirective: boolean; overrides: readonly OverrideDecl[]; structs: readonly CollectedStruct[]; symbols: readonly DeclaredSymbol[]; vars: readonly ModuleVarDecl[]; wgsl?: string }
src/compiler/ts/source-file.ts#compileTsSource  function  (source: string, options?: CompileTsSourceOptions) => CompileTsSourceResult
src/compiler/ts/source-file.ts#isTypeshadeSource  function  (source: string) => boolean
src/core/backend.ts#Backend  interface  { absentBuiltins?: ReadonlyMap<string, string>; capProfile: Readonly<Partial<Record<Capability, CapSupport>>>; caseBreak?: string; caseLabel: (value: number, scrutType: ShaderType) => string; caseLabels?: (labels: readonly string[]) => string; constDecl: (name: string, type: ShaderType, value: string) => string; dereference?: (name: string) => string; emitBinding: (b: BindingDecl) => string; emitConst: (c: ConstDecl) => string; emitFunc: (f: FuncDecl, parens?: ParenMode) => string; emitModuleVar?: (v: ModuleVarDecl) => string; emitOverride?: (o: OverrideDecl) => string; emitStruct: (s: StructDecl) => string; floatMod?: (a: string, b: string) => string; floatToInt?: (to: ShaderType, from: ShaderType, argText: string) => string; id: string; intBinop?: (bop: BinOp, b: Expr, aText: string, bText: string, type: ShaderType) => string; intrinsic: (name: string, args: string[]) => string; literal: (value: number | boolean, t: ShaderType) => string; localLet: (name: string, type: ShaderType, init: string) => string; localVar: (name: string, type: ShaderType, init?: string) => string; modulePreamble?: (m: ModuleDecl) => string; optimize: (lowered: ModuleDecl) => ModuleDecl; paramDecl?: (p: { name: string; type: ShaderType; builtin?: string; location?: number; interpolate?: string; attr?: string; mode?: "inout"; }) => string; phonyAssign?: string; placeholderStmt: (tag: string) => string; postLower?: (lowered: ModuleDecl) => ModuleDecl; preOptimize?: (lowered: ModuleDecl) => ModuleDecl; rawStmt: (s: RawStmt) => string; reference?: (lvalue: string) => string; switchHead: (scrut: string) => string; typeName: (t: ShaderType) => string; vectorCompare?: (cop: CmpOp, a: string, b: string) => string; vectorSelect?: (ifFalse: string, ifTrue: string, cond: string, type: ShaderType) => string }
src/core/backend.ts#CapProfile  type  { atomicVec2uMinMax?: <no-declaration>; bgra8unormStorage?: <no-declaration>; clipDistances?: <no-declaration>; compute?: <no-declaration>; dualSourceBlending?: <no-declaration>; f16?: <no-declaration>; float32Blend?: <no-declaration>; float32Filterable?: <no-declaration>; floatRenderTarget?: <no-declaration>; msaaTextureLoad?: <no-declaration>; multiview?: <no-declaration>; packed4x8Dot?: <no-declaration>; primitiveIndex?: <no-declaration>; storageBuffer?: <no-declaration>; storageTexture?: <no-declaration>; subgroups?: <no-declaration>; texture1d?: <no-declaration>; textureCubeArray?: <no-declaration>; textureGather?: <no-declaration> }
src/core/backend.ts#CapSupport  interface  { directive?: string; hostFeature?: string }
src/core/backend.ts#CapSupportKind  type  "directive" | "host-feature" | "native" | "unsupported"
src/core/backend.ts#Capabilities  class  { covers: (reqs: Iterable<Capability>) => boolean; has: (c: Capability) => boolean; missing: (reqs: Iterable<Capability>) => Capability[]; set: ReadonlySet<Capability> }
src/core/backend.ts#CapabilityRow  interface  { capability: Capability; declarable: boolean; support: Readonly<Record<string, CapSupportKind>> }
src/core/backend.ts#UnsupportedFeatureError  class  { cause?: unknown; code: string; hint?: string; loc?: SourceLoc; message: string; name: string; stack?: string }
src/core/backend.ts#capabilityMatrix  function  (backends: readonly Backend[]) => readonly CapabilityRow[]
src/core/backend.ts#hostFeaturesFor  function  (be: Backend, caps: readonly Capability[]) => readonly string[]
src/core/backends/glsl.ts#emitGlslFragment  function  (m: ModuleDecl, stage?: "fragment" | "vertex", opts?: GlslEmitOptions & { entryPoints?: boolean; }) => EmitFragment
src/core/backends/glsl.ts#emitGlslModule  function  (m: ModuleDecl, stage?: "fragment" | "vertex", opts?: GlslEmitOptions) => string
src/core/backends/glsl.ts#emitGlslStages  function  (m: ModuleDecl, opts?: GlslEmitOptions & { vertexEntry?: string; fragmentEntry?: string; }) => { vertex: string; fragment: string; }
src/core/backends/glsl/backend.ts#glslEs300Backend  const  Backend
src/core/backends/glsl/compute-lowering.ts#lowerComputeToFragment  function  (m: ModuleDecl) => ModuleDecl
src/core/backends/glsl/options.ts#GlslEmitOptions  interface  { emulateCompute?: boolean; floatPrecision?: "highp" | "mediump"; fp64Flavor?: Fp64Flavor; overrideValues?: Readonly<Record<string, number | boolean>>; parens?: ParenMode; plugins?: readonly EmitPlugin[] }
src/core/backends/wgsl.ts#emitBinding  const  (b: BindingDecl) => string
src/core/backends/wgsl.ts#emitConst  const  (c: ConstDecl) => string
src/core/backends/wgsl.ts#emitExpr  const  (e: Expr) => string
src/core/backends/wgsl.ts#emitFragment  const  (m: ModuleDecl, opts?: EmitOptions & { entryPoints?: boolean; }) => EmitFragment
src/core/backends/wgsl.ts#emitFunc  const  (f: FuncDecl) => string
src/core/backends/wgsl.ts#emitFuncs  function  (funcs: readonly FuncDecl[]) => string
src/core/backends/wgsl.ts#emitFuncsCsed  const  (funcs: readonly FuncDecl[]) => string
src/core/backends/wgsl.ts#emitModule  const  (m: ModuleDecl, opts?: EmitOptions) => string
src/core/backends/wgsl.ts#emitModuleAt  const  (m: ModuleDecl, level: OptLevel) => string
src/core/backends/wgsl.ts#emitStruct  const  (s: StructDecl) => string
src/core/backends/wgsl.ts#lowerWgsl  const  (m: ModuleDecl, level: OptLevel) => ModuleDecl
src/core/backends/wgsl.ts#wgslBackend  const  Backend
src/core/backends/wgsl/spelling.ts#f32Lit  function  (v: number) => string
src/core/backends/wgsl/spelling.ts#intLit  function  (v: number, scalar: "i32" | "u32") => string
src/core/backends/wgsl/spelling.ts#wgslType  function  (t: ShaderType) => string
src/core/barrier-error.ts#barrierOutsideDispatch  const  (fn: string) => Error
src/core/build-info.ts#TypeShadeBuildInfo  interface  { revision: string; version: string }
src/core/build-info.ts#buildInfo  const  TypeShadeBuildInfo
src/core/compute/runner.ts#createComputeRunner  function  (m: ModuleDecl, opts?: ComputeRunnerOptions) => Promise<ComputeRunner>
src/core/compute/runner/types.ts#ComputeBackend  type  "cpu" | "webgl2" | "webgpu"
src/core/compute/runner/types.ts#ComputeRunner  interface  { backend: "cpu" | "webgl2" | "webgpu"; dispose: () => void; rejected: readonly RejectedBackend[]; run: (input: Float32Array, invocations?: number) => Promise<Uint32Array> }
src/core/compute/runner/types.ts#ComputeRunnerOptions  interface  { device?: GpuDeviceLike; gl?: WebGL2RenderingContext; prefer?: readonly ("cpu" | "webgl2" | "webgpu")[] }
src/core/compute/runner/types.ts#GpuDeviceLike  interface  { createBindGroup: (...args: never[]) => unknown; createBuffer: (...args: never[]) => unknown; createCommandEncoder: (...args: never[]) => unknown; createComputePipeline: (...args: never[]) => unknown; createShaderModule: (...args: never[]) => unknown; queue: object }
src/core/compute/runner/types.ts#RejectedBackend  interface  { backend: "cpu" | "webgl2" | "webgpu"; reason: string }
src/core/console.ts#CONSOLE_METHODS  const  ReadonlySet<ConsoleMethod>
src/core/console.ts#ConsoleEvent  interface  { args: readonly (string | CpuValue)[]; invocation?: readonly number[]; method: ConsoleMethod; span?: SourceSpan }
src/core/console.ts#ConsoleLog  interface  { binding: number; group: number; sites: readonly ConsoleSite[] }
src/core/console.ts#ConsoleMethod  type  "debug" | "error" | "info" | "log" | "table" | "warn"
src/core/console.ts#ConsoleSink  type  (event: ConsoleEvent) => void
src/core/console.ts#ConsoleSite  interface  { args: readonly ({ readonly label: string; } | { readonly shape: ConsoleShape; })[]; method: ConsoleMethod; span?: SourceSpan; words: number }
src/core/console.ts#decodeConsole  function  (buffer: Uint32Array, log: ConsoleLog) => { events: ConsoleEvent[]; dropped: number; }
src/core/console.ts#isConsoleMethod  function  (name: string) => name is ConsoleMethod
src/core/cpu-codegen.ts#compileModuleJs  function  (m: ModuleDecl, opts?: { gpuStubs?: boolean; precision?: CpuPrecision; consoleSink?: ConsoleSink; overrides?: Readonly<Record<string, CpuValue>>; externs?: Readonly<Record<string, number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)>>; }) => CpuModule
src/core/cpu-runtime/oracle-names.ts#ORACLE_BUILTIN_NAMES  const  ReadonlySet<string>
src/core/cpu-runtime/oracle-names.ts#ORACLE_GPU_STUB_NAMES  const  ReadonlySet<string>
src/core/cpu-runtime/values.ts#CpuStruct  interface  CpuStruct
src/core/cpu-runtime/values.ts#CpuValue  type  CpuStruct | boolean | boolean[] | number | number[]
src/core/debug/dispatch.ts#WorkgroupCount  type  number | readonly [number, number, number]
src/core/debug/value.ts#createValueFormatter  function  (m: { readonly structs: readonly StructDecl[]; }, precision?: CpuPrecision) => (value: CpuValue, type?: ShaderType) => string
src/core/debug/value.ts#formatCpuValue  function  (value: CpuValue, type?: ShaderType, structs?: ReadonlyMap<string, StructDecl>, precision?: CpuPrecision) => string
src/core/decode-log.ts#DecodedName  interface  { authored: readonly string[]; emitted: string }
src/core/decode-log.ts#decodeShaderLog  function  (log: string, renames: ReadonlyMap<string, string>) => string
src/core/decode-log.ts#invertRenames  function  (renames: ReadonlyMap<string, string>) => ReadonlyMap<string, DecodedName>
src/core/device-info.ts#DeviceInfo  interface  { build: TypeShadeBuildInfo; subgroups: { readonly minSize: number; readonly maxSize: number; readonly size: number; readonly numSubgroups: number; readonly consecutive: boolean; }; tier: "cpu" | "webgl2" | "webgpu"; webgl: { readonly vendor: string; readonly renderer: string; readonly unmaskedVendor: string; readonly unmaskedRenderer: string; }; webgpu: { readonly provenance: "adapter" | "device" | "unavailable"; readonly vendor: string; readonly architecture: string; readonly device: string; readonly description: string; readonly fallback: boolean; readonly features: readonly string[]; readonly limits: Readonly<Record<string, number>>; } }
src/core/diagnostics/codes.ts#CODES  const  { readonly SD0001: { readonly code: "SD0001"; readonly summary: "matrix × vector size mismatch"; readonly hint: "a matN can only multiply a vecN of the same N"; }; readonly SD0002: { readonly code: "SD0002"; readonly summary: "binary op on mismatched vectors"; readonly hint: "both operands must be the same vector type, or one must be a scalar"; }; readonly SD0003: { readonly code: "SD0003"; readonly summary: "arithmetic op on a bool operand"; readonly hint: "bool is not a numeric type — use a comparison/logical op, or cast first"; }; readonly SD0004: { readonly code: "SD0004"; readonly summary: "binary op on incompatible types"; }; readonly SD0005: { readonly code: "SD0005"; readonly summary: "bitwise op requires a u32/i32 left operand"; readonly hint: "cast the operand with toU32()/toI32() before a bitwise op"; }; readonly SD0006: { readonly code: "SD0006"; readonly summary: "component access on a non-vector"; }; readonly SD0007: { readonly code: "SD0007"; readonly summary: "vector component out of range"; readonly hint: ".z/.w need a vec3/vec4 respectively"; }; readonly SD0008: { readonly code: "SD0008"; readonly summary: "swizzle on a non-vector"; }; readonly SD0009: { readonly code: "SD0009"; readonly summary: ".select() on a non-bool condition"; readonly hint: "the receiver of .select(a, b) must be a Node<bool>"; }; readonly SD0010: { readonly code: "SD0010"; readonly summary: "select branches have differing types"; readonly hint: "both branches of a select/ifExpr must share a type"; }; readonly SD0011: { readonly code: "SD0011"; readonly summary: "matchExpr case type does not match the default"; readonly hint: "every case value and the default must share one type"; }; readonly SD0012: { readonly code: "SD0012"; readonly summary: "statement sink not installed"; readonly hint: "import typeshade from its entry, not a deep path"; }; readonly SD0013: { readonly code: "SD0013"; readonly summary: "no active builder"; readonly hint: "call Let/Var/If/Loop/… inside an fn / If / Loop body"; }; readonly SD0014: { readonly code: "SD0014"; readonly summary: "override (specialization constant) must be a WGSL scalar type"; readonly hint: "overrideConst supports bool/i32/u32/f32 only — WGSL forbids vec/matrix/array/struct overrides; decompose into per-component scalar overrides"; }; readonly SD0015: { readonly code: "SD0015"; readonly summary: "array-texture layer must be an integer"; readonly hint: "a fractional layer literal is a naga compile error in WGSL but silently rounds in GLSL (layer = floor(z + 0.5), so 1.5 reads layer 2) — the backends would diverge; pass an integer, or an i32/u32 node"; }; readonly SD0016: { readonly code: "SD0016"; readonly summary: "host-owned resource has a shape the target cannot spell"; readonly hint: "hostUniform takes a scalar/vector/matrix — a host-owned STRUCT is hostBlock, which chooses its GLSL spelling with `glsl: \"loose\" | \"std140-block\"`; a loose block flattens to one uniform per member, so its members must themselves be scalar/vector/matrix"; }; readonly SD0017: { readonly code: "SD0017"; readonly summary: "literal cannot be spelled by the target"; readonly hint: "an i32/u32 literal must be an integer inside its 32-bit range and a float literal must be finite — neither WGSL nor GLSL has a NaN/Infinity spelling, and an out-of-range integer literal is a driver compile error; clamp or wrap the host-side value before it becomes a literal (X-GIS #2276)"; }; readonly SD0020: { readonly code: "SD0020"; readonly summary: "module validation failed"; }; readonly SD0030: { readonly code: "SD0030"; readonly summary: "unsupported feature for this backend"; readonly hint: "see AUTHORING.md#capabilities--extensions for the per-backend support table; a capability the target has no capProfile row for fails closed by design"; }; readonly SD0040: { readonly code: "SD0040"; readonly summary: "f64 type leaked past fp64Lower into a backend emitter"; readonly hint: "internal invariant — the fp64 lowering pass must rewrite every f64 before emit; report a shader-dsl bug"; }; readonly SD0041: { readonly code: "SD0041"; readonly summary: "unsupported operation on f64 operands"; readonly hint: "an f64 takes the operators, the comparisons, the math functions and the derivatives of an f32; what reads the bits or the format of an f32 (bitcast, the pack family, quantizeToF16) and the subgroup operations have no emulation — narrow explicitly first: f32(x) on a scalar and vecN(v) on a vector in a \"use typeshade\" program, toF32(x) in the fn() EDSL"; }; readonly SD0042: { readonly code: "SD0042"; readonly summary: "conflicting fp64 guard declaration"; readonly hint: "the '_fp64' binding is reserved for the auto-injected guard texture (texture_2d<f32>) — remove the conflicting declaration, or pin the slot with fp64Guard({ group, binding })"; }; readonly SD0043: { readonly code: "SD0043"; readonly summary: "reserved fp64 name"; readonly hint: "fp64Lower injects df64_* emulation fns and DF64VecN structs under those names — rename the colliding declaration"; }; readonly SD0044: { readonly code: "SD0044"; readonly summary: "f64 in an interpolated @location IO field"; readonly hint: "interpolating hi/lo pairs is numerically wrong — narrow first (f32(x), or toF32(x) in the fn() EDSL), or read the double where it is needed: a uniform or storage binding carries an f64 and every stage can read one"; }; readonly SD0107: { readonly code: "SD0107"; readonly summary: "assignment to an immutable 'let' binding"; readonly hint: "declare the binding with Var() instead of Let() to mutate it"; }; readonly SD0108: { readonly code: "SD0108"; readonly summary: "smoothstep with constant edge0 > edge1 (undefined in GLSL ES)"; readonly hint: "write 1 − smoothstep(lo, hi, x) instead of reversing the edges"; }; readonly SD0109: { readonly code: "SD0109"; readonly summary: "a fragment-only builtin is reachable from a vertex or compute entry"; readonly hint: "the fix is per-builtin and named in the diagnostic message itself — the fragment-only-builtin rule table (FRAGMENT_ONLY_IDS) is the single fix-authority"; }; readonly SD0110: { readonly code: "SD0110"; readonly summary: "portable declared on a non-compute entry"; readonly hint: "portable is the compute-tier declaration — it needs stage: 'compute'"; }; readonly SD0111: { readonly code: "SD0111"; readonly summary: "portable kernel outside the gather-only tier"; readonly hint: "the portable tier is out[gid.x] = f(reads): a 1-D gid and workgroup, one u32 storage output written once at the invocation index, a vec4<u32> dispatch uniform, no raw statements — restructure the kernel, or drop `portable` so that it runs on WebGL2 as the pass program (Rule 8.24)"; }; readonly SD0112: { readonly code: "SD0112"; readonly summary: "a local name is declared twice in one function"; readonly hint: "rename one of the two bindings, or omit the name (b.let(value) / b.var(type)) to take a function-unique auto name — the optimizer keys its per-function maps on the name alone, so two bindings sharing one name collapse into one (X-GIS #2341)"; }; readonly SD0113: { readonly code: "SD0113"; readonly summary: "a fn whose body returns nothing at the TypeScript level returns a value at run time"; readonly hint: "name the return type in the fn() call — fn(name, params, <type>, body) — so the handle carries the key its callers need"; }; readonly SD0114: { readonly code: "SD0114"; readonly summary: "a variable a function reads has no declaration in the module"; readonly hint: "add the handle that owns it to module({ uses: [...] }) — a uniformStruct or storageBuffer left out of `uses` emits no var declaration, and the module is rejected at pipeline creation"; }; readonly SD0115: { readonly code: "SD0115"; readonly summary: "a branch body returned a value, which a branch cannot carry out"; readonly hint: "an If/elif/else body is a statement block: write Return(value) for an early return, when(cond, () => a, () => b) for a value, or assign to a Var"; }; readonly SD0116: { readonly code: "SD0116"; readonly summary: "a scalar cast applied to a non-scalar value"; readonly hint: "f32/i32/u32/f64 and the .f32()/.i32()/.u32()/.f64() methods convert one scalar — convert per component, or rebuild the vector with vec3(a.f32(), b.f32(), c.f32())"; }; readonly SD0117: { readonly code: "SD0117"; readonly summary: "a one-argument .at(i) on a node that is not an array"; readonly hint: "only an array node carries its element type — pass the element explicitly as .at(i, elemType)"; }; readonly SD0118: { readonly code: "SD0118"; readonly summary: "grad cannot differentiate this function"; readonly hint: "the detail names the construct and what to write instead; grad differentiates f32, float-vector and float-matrix arithmetic, the component-wise builtins, if, switch and for, and calls to other functions of the module"; }; }
src/core/diagnostics/codes.ts#ErrorCode  type  "SD0001" | "SD0002" | "SD0003" | "SD0004" | "SD0005" | "SD0006" | "SD0007" | "SD0008" | "SD0009" | "SD0010" | "SD0011" | "SD0012" | "SD0013" | "SD0014" | "SD0015" | "SD0016" | "SD0017" | "SD0020" | "SD0030" | "SD0040" | "SD0041" | "SD0042" | "SD0043" | "SD0044" | "SD0107" | "SD0108" | "SD0109" | "SD0110" | "SD0111" | "SD0112" | "SD0113" | "SD0114" | "SD0115" | "SD0116" | "SD0117" | "SD0118"
src/core/diagnostics/codes.ts#ErrorCodeDef  interface  { code: string; hint?: string; summary: string }
src/core/diagnostics/error.ts#ShaderDslError  type  { cause?: unknown; code: string; hint?: string; loc?: SourceLoc; message: string; name: string; stack?: string }
src/core/diagnostics/error.ts#SourceLoc  interface  { col: number; file: string; line: number }
src/core/diagnostics/error.ts#TypeShadeError  class  { cause?: unknown; code: string; hint?: string; loc?: SourceLoc; message: string; name: string; stack?: string }
src/core/diagnostics/error.ts#dslError  function  (code: "SD0001" | "SD0002" | "SD0003" | "SD0004" | "SD0005" | "SD0006" | "SD0007" | "SD0008" | "SD0009" | "SD0010" | "SD0011" | "SD0012" | "SD0013" | "SD0014" | "SD0015" | "SD0016" | "SD0017" | "SD0020" | "SD0030" | "SD0040" | "SD0041" | "SD0042" | "SD0043" | "SD0044" | "SD0107" | "SD0108" | "SD0109" | "SD0110" | "SD0111" | "SD0112" | "SD0113" | "SD0114" | "SD0115" | "SD0116" | "SD0117" | "SD0118", detail?: string, opts?: { hint?: string; loc?: SourceLoc; }) => TypeShadeError
src/core/diagnostics/error.ts#formatLoc  const  (loc: SourceLoc) => string
src/core/diagnostics/loc.ts#isSourceTracing  const  () => boolean
src/core/diagnostics/loc.ts#setSourceTracing  const  (on: boolean) => void
src/core/diagnostics/report.ts#DiagnoseOptions  interface  { backend?: Backend; config?: LintConfig; rules?: "all" | "core" }
src/core/diagnostics/report.ts#DiagnosticReport  interface  { diagnostics: readonly Diagnostic[]; summary: LintSummary }
src/core/diagnostics/report.ts#diagnose  function  (m: ModuleDecl, opts?: DiagnoseOptions) => DiagnosticReport
src/core/diagnostics/report.ts#formatReport  function  (report: DiagnosticReport) => string
src/core/emit-alias.ts#aliasShaderTypes  function  (src: string, renames?: Map<string, string>) => string
src/core/emit-identity.ts#EmitIdentityInput  interface  { emulateCompute?: boolean; fp64Flavor?: Fp64Flavor; overrideValues?: Readonly<Record<string, number | boolean>>; parens?: ParenMode; plugins?: readonly EmitPlugin[] }
src/core/emit-identity.ts#EmitTarget  type  "glsl-es300" | "wgsl"
src/core/emit-identity.ts#emitIdentity  function  (target: EmitTarget, opts?: EmitIdentityInput, m?: ModuleDecl) => string
src/core/emit-minify.ts#MinifyOptions  interface  { numbers?: "f32" | boolean }
src/core/emit-minify.ts#minifyShaderText  function  (src: string, opts?: MinifyOptions) => string
src/core/emit-prune.ts#pruneRedundantPrototypes  function  (src: string) => string
src/core/emit-reflection.ts#emitModuleWithReflection  function  (m: ModuleDecl, be: Backend) => { code: string; reflection: Reflection; }
src/core/emit.ts#EmitOptions  interface  { fp64Flavor?: Fp64Flavor; parens?: ParenMode; plugins?: readonly EmitPlugin[] }
src/core/emit.ts#EmitPlugin  interface  { identity?: string; name: string; transformIR?: (lowered: ModuleDecl) => ModuleDecl; transformText?: (code: string) => string }
src/core/emit.ts#lowerForBackend  function  (m: ModuleDecl, be: Backend, level?: OptLevel, fp64Flavor?: Fp64Flavor, onStage?: StageSink) => ModuleDecl
src/core/fp64/df64-lib.ts#FP64_GUARD_NAME  const  "_fp64"
src/core/fp64/df64-lib.ts#Fp64GuardHandle  interface  { binding: BindingDecl; type: ShaderType }
src/core/fp64/df64-lib.ts#fp64Guard  function  (at: { group: number; binding: number; }) => Fp64GuardHandle
src/core/fp64/df64-lib/split.ts#splitF64  function  (x: number) => [hi: number, lo: number]
src/core/fp64/flavor-select.ts#Fp64FlavorSignals  interface  { adapterInfo?: { readonly vendor?: string; readonly architecture?: string; }; rendererString?: string; userAgent?: string }
src/core/fp64/flavor-select.ts#isAppleGpu  function  (s: Fp64FlavorSignals) => boolean
src/core/fp64/flavor-select.ts#recommendFp64Flavor  function  (s: Fp64FlavorSignals) => Fp64Flavor
src/core/fragment.ts#EmitFragment  interface  { declares: FragmentDeclares; preamble: readonly string[]; requires: readonly string[]; source: string }
src/core/fragment.ts#FragmentDeclares  interface  { bindings: readonly string[]; consts: readonly string[]; entryPoints: readonly string[]; functions: readonly string[]; overrides: readonly string[]; structs: readonly string[] }
src/core/fuse-plan.ts#FuseScope  interface  { recorded: number; scratch: { (length: number, element?: "f32"): Buffer<f32>; (length: number, element: "i32"): Buffer<i32>; (length: number, element: "u32"): Buffer<u32>; (length: number, element: "vec4f"): Buffer<vec4>; } }
src/core/fuse-report.ts#FuseReport  interface  { chunk?: { readonly key: string; readonly units: number; readonly elapsedMs: number; }; dispatches: number; groups: readonly { readonly calls: readonly string[]; readonly fused: boolean; readonly tier: "cpu" | "webgl2" | "webgpu"; readonly dispatches: number; readonly why?: string; readonly workgroupShapes?: readonly (readonly [number, number, number])[]; readonly gpuTime?: number; readonly indirect?: true; }[]; inOrder?: true; submissions: number; tier: "cpu" | "webgl2" | "webgpu"; webgpuScratch?: { readonly allocations: number; readonly allocatedBytes: number; readonly reuses: number; readonly reusedBytes: number; } }
src/core/fuse-report.ts#mergeReports  function  (reports: readonly FuseReport[]) => FuseReport
src/core/host-entry.ts#DeviceReport  interface  { features: readonly string[]; limits: Readonly<Record<string, number>> }
src/core/host-entry.ts#callDevice  function  () => Promise<DeviceReport>
src/core/intrinsics.ts#ATOMIC_INTRINSICS  const  Readonly<Record<string, { readonly arity: 1 | 2 | 3; readonly returns: "casResult" | "value" | "void"; }>>
src/core/intrinsics.ts#BARRIER_INTRINSICS  const  ReadonlySet<string>
src/core/intrinsics.ts#DERIVATIVE_INTRINSICS  const  ReadonlySet<string>
src/core/intrinsics.ts#INTRINSICS  const  Readonly<Record<string, Spelling>>
src/core/intrinsics.ts#INTRINSIC_BINDING_REFS  const  Readonly<Record<string, readonly string[]>>
src/core/intrinsics.ts#INTRINSIC_HELPERS  const  Readonly<Record<string, { readonly fn: string; readonly def: string; }>>
src/core/intrinsics.ts#IntrinsicTarget  type  "glsl" | "wgsl"
src/core/intrinsics.ts#PACKED_4X8_IDS  const  ReadonlySet<string>
src/core/intrinsics.ts#PACKED_4X8_LANGUAGE_FEATURE  const  "packed_4x8_integer_dot_product"
src/core/intrinsics.ts#PORTABLE_INTRINSICS  const  ReadonlySet<string>
src/core/intrinsics.ts#PRE_EMIT_INTRINSICS  const  ReadonlySet<string>
src/core/intrinsics.ts#SUBGROUP_FOLDS  const  ReadonlySet<string>
src/core/intrinsics.ts#SUBGROUP_INTRINSICS  const  ReadonlySet<string>
src/core/intrinsics.ts#SUBGROUP_LANE_READS  const  ReadonlySet<string>
src/core/intrinsics.ts#TEXTURE_GATHER_IDS  const  ReadonlySet<string>
src/core/intrinsics.ts#intrinsicNeedsAtomArgs  const  (name: string) => boolean
src/core/intrinsics.ts#isAtomicIntrinsic  const  (name: string) => boolean
src/core/intrinsics.ts#isBarrierIntrinsic  const  (name: string) => boolean
src/core/intrinsics.ts#isKnownIntrinsic  const  (name: string) => boolean
src/core/intrinsics.ts#spellIntrinsic  function  (target: IntrinsicTarget, name: string, args: readonly string[]) => string
src/core/ir/builder.ts#Break  const  () => void
src/core/ir/builder.ts#Builder  class  { addAssign: <K extends string>(target: Node<K>, value: ArithArg<K>) => void; assign: <K extends string>(target: ReadonlyNode<K>, value: ReadonlyNode<K>) => void; assignOp: <K extends string>(target: ReadonlyNode<K>, bop: BinOp, value: ArithArg<K>) => void; autoName: () => string; autoNames: { n: number; }; break: () => void; call: (node: ReadonlyNode<string>) => void; child: () => Builder; continue: () => void; discard: () => void; forRange: { <K extends string>(init: ReadonlyNode<K>, cond: (i: Node<K>) => ReadonlyNode<"bool">, body: (b: Builder, i: Node<K>) => void | ReadonlyNode<string>, step?: number | ReadonlyNode<ScalarKey>): void; <K extends string>(name: string, init: ReadonlyNode<K>, cond: (i: Node<K>) => ReadonlyNode<"bool">, body: (b: Builder, i: Node<K>) => void | ReadonlyNode<string>, step?: number | ReadonlyNode<ScalarKey>): void; }; if: (cond: ReadonlyNode<"bool">, body: (b: Builder) => void | ReadonlyNode<string>) => IfChain; inferredVar: () => { ref: (type: ShaderType) => Node<string>; commit: (type: ShaderType) => void; cancel: () => void; }; let: { <K extends string>(value: ReadonlyNode<K>): ReadonlyNode<K>; <K extends string>(name: string, value: ReadonlyNode<K>): ReadonlyNode<K>; }; placeholder: (tag: string) => void; push: (s: Stmt) => void; raw: (payload: RawPayload) => void; ret: (value?: ReadonlyNode<string>) => void; stmts: Stmt[]; switch: (scrut: ReadonlyNode<"i32" | "u32">, cases: [number, (b: Builder) => void | ReadonlyNode<string>][], defaultBody?: (b: Builder) => void | ReadonlyNode<string>) => void; var: { <T extends ShaderType>(type: T, init?: ReadonlyNode<KeyOf<T>>): Node<KeyOf<T>>; <T extends ShaderType>(name: string, type: T, init?: ReadonlyNode<KeyOf<T>>): Node<KeyOf<T>>; } }
src/core/ir/builder.ts#Call  const  (node: ReadonlyNode<string>) => void
src/core/ir/builder.ts#ConstExprDecl  interface  { cpuValue: number; name: string; node: ReadonlyNode<KeyOf<T>>; type: ShaderType; valueExpr?: Expr; wgslValue: number }
src/core/ir/builder.ts#Continue  const  () => void
src/core/ir/builder.ts#Discard  const  () => void
src/core/ir/builder.ts#FnHandle  type  FuncDecl & { (args: { readonly [K in keyof P]: number | ReadonlyNode<KeyOf<ParamTypeOf<P[K]>>> | (P[K] extends StructParamHandle ? StructArg<string> : never); }): Node<R>; (...args: (StructArg<string> | NodeLike)[]): Node<R>; } & { readonly decl: FuncDecl; }
src/core/ir/builder.ts#FnParamSpec  type  { [x: string]: ParamAttr | StructParamHandle | ShaderType; }
src/core/ir/builder.ts#If  const  (cond: ReadonlyNode<"bool">, body: () => void | ReadonlyNode<string>) => IfChain
src/core/ir/builder.ts#IfChain  class  { arms: { cond: Expr; body: Stmt[]; }[]; elif: (cond: ReadonlyNode<"bool">, body: (b: Builder) => void | ReadonlyNode<string>) => IfChain; else: (body: (b: Builder) => void | ReadonlyNode<string>) => void; parent: Builder; setElse: (body: Stmt[]) => void }
src/core/ir/builder.ts#Let  function  { <K extends string>(value: ReadonlyNode<K>): ReadonlyNode<K>; <K extends string>(name: string, value: ReadonlyNode<K>): ReadonlyNode<K>; }
src/core/ir/builder.ts#Loop  function  { (count: number, body: (i: Node<"u32">) => void | ReadonlyNode<string>): void; (name: string, count: number, body: (i: Node<"u32">) => void | ReadonlyNode<string>): void; <K extends string>(init: ReadonlyNode<K>, cond: (i: Node<K>) => ReadonlyNode<"bool">, body: (i: Node<K>) => void | ReadonlyNode<string>, step?: number | ReadonlyNode<ScalarKey>): void; <K extends string>(name: string, init: ReadonlyNode<K>, cond: (i: Node<K>) => ReadonlyNode<"bool">, body: (i: Node<K>) => void | ReadonlyNode<string>, step?: number | ReadonlyNode<ScalarKey>): void; }
src/core/ir/builder.ts#ModuleParts  interface  { bindings?: readonly BindingDecl[]; consts?: readonly ConstDecl[]; diagnostics?: readonly DiagnosticDirective[]; enables?: readonly DeclarableCapability[]; externs?: readonly (ExternFnDecl | ExternVarDecl)[]; funcs?: Readonly<Record<string, FuncDecl>> | readonly FuncDecl[]; overrides?: readonly OverrideDecl[]; structs?: readonly StructDecl[]; uses?: readonly UsesHandle[]; vars?: readonly ModuleVarDecl[] }
src/core/ir/builder.ts#OverrideHandle  interface  { decl: OverrideDecl; node: ReadonlyNode<K> }
src/core/ir/builder.ts#Return  const  (value?: ReadonlyNode<string>) => void
src/core/ir/builder.ts#ReturnIf  const  (cond: ReadonlyNode<"bool">, value?: ReadonlyNode<string>) => void
src/core/ir/builder.ts#Switch  function  (scrut: ReadonlyNode<"i32" | "u32">) => SwitchChain
src/core/ir/builder.ts#SwitchChain  class  { case: (value: number, body: () => void) => SwitchChain; cases: [number, () => void][]; default: (body?: () => void) => void; scrut: ReadonlyNode<"i32" | "u32"> }
src/core/ir/builder.ts#UsesHandle  type  { readonly struct: StructDecl; readonly binding: BindingDecl; } | { readonly decl: ConstDecl | StructDecl; } | { readonly binding: BindingDecl; readonly elementDecl?: StructDecl; }
src/core/ir/builder.ts#Var  function  { <K extends string>(init: ReadonlyNode<K>): Node<K>; <T extends ShaderType>(type: T, init?: ReadonlyNode<KeyOf<T>>): Node<KeyOf<T>>; <T extends ShaderType>(name: string, type: T, init?: ReadonlyNode<KeyOf<T>>): Node<KeyOf<T>>; <K extends string>(name: string, init: ReadonlyNode<K>): Node<K>; }
src/core/ir/builder.ts#condExpr  function  <K extends string>(arms: readonly (readonly [ReadonlyNode<"bool">, () => ReadonlyNode<K>])[], elseVal: () => ReadonlyNode<K>) => Node<K>
src/core/ir/builder.ts#constExpr  function  <T extends ShaderType>(name: string, type: T, value: Node<string>) => ConstExprDecl<T>
src/core/ir/builder.ts#fn  function  { <P extends FnParamSpec, R extends string>(params: P, body: FnBodyValue<P, R>, opts?: FnOpts): FnHandle<P, R>; <P extends FnParamSpec, R extends string>(name: string, params: P, body: FnBodyValue<P, R>, opts?: FnOpts): FnHandle<P, R>; <P extends FnParamSpec>(params: P, body: FnBodyVoid<P>, opts?: FnOpts): FnHandle<P, "void">; <P extends FnParamSpec>(name: string, params: P, body: FnBodyVoid<P>, opts?: FnOpts): FnHandle<P, "void">; <P extends FnParamSpec, T extends ShaderType>(params: P, ret: T, body: FnBody<P, KeyOf<T>>, opts?: FnOpts): FnHandle<P, KeyOf<T>>; <P extends FnParamSpec, T extends ShaderType>(name: string, params: P, ret: T, body: FnBody<P, KeyOf<T>>, opts?: FnOpts): FnHandle<P, KeyOf<T>>; }
src/core/ir/builder.ts#ifExpr  function  <K extends string>(cond: ReadonlyNode<"bool">, thenVal: () => ReadonlyNode<K>, elseVal: () => ReadonlyNode<K>) => Node<K>
src/core/ir/builder.ts#module  function  (parts: ModuleParts) => ModuleDecl
src/core/ir/builder.ts#overrideConst  function  <T extends ShaderType>(name: string, type: T, defaultValue: number | boolean) => OverrideHandle<KeyOf<T>>
src/core/ir/builder.ts#rawStmt  function  (payload: RawPayload) => RawStmt
src/core/ir/builder.ts#reduce  function  <K extends string, J extends string>(init: ReadonlyNode<K>, loopInit: ReadonlyNode<J>, cond: (i: Node<J>) => ReadonlyNode<"bool">, body: (acc: Node<K>, i: Node<J>) => ReadonlyNode<K>, step?: number | ReadonlyNode<ScalarKey>) => Node<K>
src/core/ir/builder.ts#when  function  { <K extends string>(cond: ReadonlyNode<"bool">, thenVal: () => ReadonlyNode<K>, elseVal: () => ReadonlyNode<K>): Node<K>; <K extends string>(arms: readonly (readonly [ReadonlyNode<"bool">, () => ReadonlyNode<K>])[], elseVal: () => ReadonlyNode<K>): Node<K>; }
src/core/ir/builder/extern.ts#ExternFn  type  { decl: ExternFnDecl }
src/core/ir/builder/extern.ts#ExternVarHandle  interface  { decl: ExternVarDecl; node: ReadonlyNode<K> }
src/core/ir/builder/extern.ts#ParamSpec  type  { [x: string]: ShaderType; }
src/core/ir/builder/extern.ts#externFn  function  <P extends ParamSpec, R extends ShaderType>(name: string, params: P, ret: R) => ExternFn<P, R>
src/core/ir/builder/extern.ts#externVar  function  <T extends ShaderType>(name: string, type: T, opts?: { spelling?: { wgsl?: string; glsl?: string; }; stage?: "compute" | "fragment" | "vertex"; }) => ExternVarHandle<KeyOf<T>>
src/core/ir/node.ts#ArithArg  type  K extends `vec${number}<${infer E}>` ? number | ReadonlyNode<KindScalar<E>> | ReadonlyNode<K> : number | ReadonlyNode<KindScalar<K>>
src/core/ir/node.ts#CmpArg  type  ReadonlyNode<KindScalar<K>> | number
src/core/ir/node.ts#EnumU32  interface  { members: { readonly [K in keyof M]: Node<"u32">; }; values: M }
src/core/ir/node.ts#Float64Key  type  "f64" | `vec${number}<f64>`
src/core/ir/node.ts#FloatKey  type  "f32" | `vec${number}<f32>`
src/core/ir/node.ts#IntKey  type  "i32" | "u32" | `vec${number}<i32>` | `vec${number}<u32>`
src/core/ir/node.ts#NODE_BRAND  const  typeof NODE_BRAND
src/core/ir/node.ts#Node  class  { __k?: K; a: Node<ElemKey<K>>; add: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; addAssign: (value: ArithArg<K>) => void; and: (o: ReadonlyNode<"bool">) => Node<"bool">; assign: (value: ArithArg<K>) => void; at: { <T extends ShaderType>(idx: number | ReadonlyNode<ScalarKey>, elem: T): Node<KeyOf<T>>; (this: ReadonlyNode<`array<${string}>`>, idx: number | ReadonlyNode<ScalarKey>): Node<ArrayElemKey<K>>; }; b: Node<ElemKey<K>>; bgr: Node<`vec3<${ElemKey<K>}>`>; bgra: Node<`vec4<${ElemKey<K>}>`>; bin: (bop: BinOp, o: NodeLike) => Node<string>; bitAnd: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; bitBin: (bop: BinOp, o: NodeLike) => Node<string>; bitOr: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; bitXor: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; cmp: (cop: CmpOp, o: NodeLike) => Node<"bool">; comp: (field: "w" | "x" | "y" | "z") => Node<ElemKey<K>>; compound: (bop: BinOp, value: ArithArg<K>) => void; div: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; divAssign: (value: ArithArg<K>) => void; eq: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; expr: Expr; f32: (this: ReadonlyNode<NonComposite<K>>) => Node<"f32">; f64: (this: ReadonlyNode<NonComposite<K>>) => Node<"f64">; g: Node<ElemKey<K>>; ge: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; gt: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; i32: (this: ReadonlyNode<NonComposite<K>>) => Node<"i32">; le: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; liftArg: (o: NodeLike) => ReadonlyNode<string>; logical: (lop: "&&" | "||", o: ReadonlyNode<"bool">) => Node<"bool">; lt: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; mod: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; mul: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; mulAssign: (value: ArithArg<K>) => void; ne: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; neg: () => Node<K>; not: (this: ReadonlyNode<"bool">) => Node<"bool">; or: (o: ReadonlyNode<"bool">) => Node<"bool">; r: Node<ElemKey<K>>; rgb: Node<`vec3<${ElemKey<K>}>`>; select: { (this: ReadonlyNode<"bool">, a: number, b: number): Node<"f32">; <R extends string>(this: ReadonlyNode<"bool">, a: number | ReadonlyNode<R>, b: number | ReadonlyNode<R>): Node<R>; }; shl: (o: number | ReadonlyNode<"u32">) => Node<K>; shr: (o: number | ReadonlyNode<"u32">) => Node<K>; sub: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; subAssign: (value: ArithArg<K>) => void; swizzle: <S extends string>(comps: S) => Node<SwizzleKey<K, S>>; type: ShaderType; u32: (this: ReadonlyNode<NonComposite<K>>) => Node<"u32">; w: Node<ElemKey<K>>; x: Node<ElemKey<K>>; xy: Node<`vec2<${ElemKey<K>}>`>; xyz: Node<`vec3<${ElemKey<K>}>`>; y: Node<ElemKey<K>>; yzx: Node<`vec3<${ElemKey<K>}>`>; z: Node<ElemKey<K>>; zxy: Node<`vec3<${ElemKey<K>}>`>; zyx: Node<`vec3<${ElemKey<K>}>`> }
src/core/ir/node.ts#NodeLike  type  ReadonlyNode<any> | number
src/core/ir/node.ts#NonComposite  type  K extends `mat${string}` | `vec${string}` ? never : K
src/core/ir/node.ts#ReadonlyNode  class  { __k?: K; a: Node<ElemKey<K>>; add: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; and: (o: ReadonlyNode<"bool">) => Node<"bool">; at: { <T extends ShaderType>(idx: number | ReadonlyNode<ScalarKey>, elem: T): Node<KeyOf<T>>; (this: ReadonlyNode<`array<${string}>`>, idx: number | ReadonlyNode<ScalarKey>): Node<ArrayElemKey<K>>; }; b: Node<ElemKey<K>>; bgr: Node<`vec3<${ElemKey<K>}>`>; bgra: Node<`vec4<${ElemKey<K>}>`>; bin: (bop: BinOp, o: NodeLike) => Node<string>; bitAnd: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; bitBin: (bop: BinOp, o: NodeLike) => Node<string>; bitOr: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; bitXor: (o: number | ReadonlyNode<K & ("i32" | "u32")>) => Node<K>; cmp: (cop: CmpOp, o: NodeLike) => Node<"bool">; comp: (field: "w" | "x" | "y" | "z") => Node<ElemKey<K>>; div: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; eq: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; expr: Expr; f32: (this: ReadonlyNode<NonComposite<K>>) => Node<"f32">; f64: (this: ReadonlyNode<NonComposite<K>>) => Node<"f64">; g: Node<ElemKey<K>>; ge: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; gt: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; i32: (this: ReadonlyNode<NonComposite<K>>) => Node<"i32">; le: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; liftArg: (o: NodeLike) => ReadonlyNode<string>; logical: (lop: "&&" | "||", o: ReadonlyNode<"bool">) => Node<"bool">; lt: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; mod: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; mul: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; ne: (this: ReadonlyNode<NonComposite<K>>, o: CmpArg<K>) => Node<"bool">; neg: () => Node<K>; not: (this: ReadonlyNode<"bool">) => Node<"bool">; or: (o: ReadonlyNode<"bool">) => Node<"bool">; r: Node<ElemKey<K>>; rgb: Node<`vec3<${ElemKey<K>}>`>; select: { (this: ReadonlyNode<"bool">, a: number, b: number): Node<"f32">; <R extends string>(this: ReadonlyNode<"bool">, a: number | ReadonlyNode<R>, b: number | ReadonlyNode<R>): Node<R>; }; shl: (o: number | ReadonlyNode<"u32">) => Node<K>; shr: (o: number | ReadonlyNode<"u32">) => Node<K>; sub: { <K2 extends `vec${number}<${K}>`>(this: ReadonlyNode<NonComposite<K>>, o: ReadonlyNode<K2>): Node<K2>; (this: ReadonlyNode<"f32">, o: ReadonlyNode<"f64">): Node<"f64">; (o: ArithArg<K>): Node<K>; }; swizzle: <S extends string>(comps: S) => Node<SwizzleKey<K, S>>; type: ShaderType; u32: (this: ReadonlyNode<NonComposite<K>>) => Node<"u32">; w: Node<ElemKey<K>>; x: Node<ElemKey<K>>; xy: Node<`vec2<${ElemKey<K>}>`>; xyz: Node<`vec3<${ElemKey<K>}>`>; y: Node<ElemKey<K>>; yzx: Node<`vec3<${ElemKey<K>}>`>; z: Node<ElemKey<K>>; zxy: Node<`vec3<${ElemKey<K>}>`>; zyx: Node<`vec3<${ElemKey<K>}>`> }
src/core/ir/node.ts#ScalarCastSource  type  "bool" | "f32" | "f64" | "i32" | "u32"
src/core/ir/node.ts#SwizzleKey  type  StrLen<S, []> extends 1 ? ElemKey<K> : `vec${StrLen<S, []> & number}<${ElemKey<K>}>`
src/core/ir/node.ts#TexelKey  type  K extends `${string}<${infer E}>` ? `vec4<${E}>` : never
src/core/ir/node.ts#TextureLoad2dKey  type  "texture_2d<f32>" | "texture_2d<i32>" | "texture_2d<u32>" | "texture_multisampled_2d<f32>"
src/core/ir/node.ts#TextureLoadArrayKey  type  "texture_2d_array<f32>" | "texture_2d_array<i32>" | "texture_2d_array<u32>"
src/core/ir/node.ts#abs  const  <K extends FloatKey | Float64Key | IntKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#acos  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#acosh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#add  function  { <E extends string, N extends number>(a: ReadonlyNode<E>, b: ReadonlyNode<`vec${N}<${E}>`>): Node<`vec${N}<${E}>`>; <K extends string>(a: ReadonlyNode<K>, b: ArithArg<K>): Node<K>; <K extends string>(a: number, b: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#arrayLit  const  <E extends ShaderType, const I extends readonly ReadonlyNode[]>(elem: E, ...items: I) => Node<`array<${KeyOf<E>},${I["length"]}>`>
src/core/ir/node.ts#asin  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#asinh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#atan  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#atan2  function  { <K extends FloatKey | Float64Key>(y: ReadonlyNode<K>, x: NoInfer<ArithArg<K>>): Node<K>; <K extends 'f32' | 'f64'>(y: number, x: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#atanh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#bindingRef  function  <T extends ShaderType>(name: string, type: T) => Node<KeyOf<T>>
src/core/ir/node.ts#bitcastF32  const  (v: ReadonlyNode<"u32">) => Node<"f32">
src/core/ir/node.ts#bitcastU32  const  (v: ReadonlyNode<"f32">) => Node<"u32">
src/core/ir/node.ts#bool  const  (v: boolean) => Node<"bool">
src/core/ir/node.ts#ceil  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#clamp  const  <K extends FloatKey | Float64Key | IntKey>(x: ReadonlyNode<K>, lo: NoInfer<ArithArg<K>>, hi: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#constRef  function  <T extends ShaderType = { readonly kind: "scalar"; readonly scalar: "f32"; }>(name: string, type?: T) => ReadonlyNode<KeyOf<T>>
src/core/ir/node.ts#construct  const  <T extends ShaderType>(type: T, args: NodeLike[]) => Node<KeyOf<T>>
src/core/ir/node.ts#cos  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#cosh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#cross  const  <K extends 'vec3<f32>' | 'vec3<f64>'>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>) => Node<K>
src/core/ir/node.ts#degrees  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#distance  function  { <K extends `vec${number}<f64>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"f64">; <K extends `vec${number}<f32>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"f32">; }
src/core/ir/node.ts#div  function  { <E extends string, N extends number>(a: ReadonlyNode<E>, b: ReadonlyNode<`vec${N}<${E}>`>): Node<`vec${N}<${E}>`>; <K extends string>(a: ReadonlyNode<K>, b: ArithArg<K>): Node<K>; <K extends string>(a: number, b: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#dot  function  { <K extends `vec${number}<f64>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"f64">; <K extends `vec${number}<i32>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"i32">; <K extends `vec${number}<u32>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"u32">; <K extends `vec${number}<f32>`>(a: ReadonlyNode<K>, b: NoInfer<ReadonlyNode<K>>): Node<"f32">; }
src/core/ir/node.ts#dpdx  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#dpdy  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#enumU32  function  <const M extends Record<string, number>>(values: M) => EnumU32<M>
src/core/ir/node.ts#exp  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#exp2  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#externRef  function  <T extends ShaderType>(name: string, type: T) => ReadonlyNode<KeyOf<T>>
src/core/ir/node.ts#f32  function  { (v: number): Node<"f32">; (x: ReadonlyNode<ScalarCastSource>): Node<"f32">; }
src/core/ir/node.ts#f64  function  { (v: number): Node<"f64">; (x: ReadonlyNode<ScalarCastSource>): Node<"f64">; }
src/core/ir/node.ts#f64FromParts  const  (hi: number | ReadonlyNode<"f32">, lo: number | ReadonlyNode<"f32">) => Node<"f64">
src/core/ir/node.ts#f64GuardOne  const  () => Node<"f32">
src/core/ir/node.ts#f64Parts  const  (x: ReadonlyNode<"f64">) => Node<"vec2<f32>">
src/core/ir/node.ts#floor  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#fma  const  <K extends FloatKey | Float64Key>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>, c: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#fract  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#fwidth  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#i32  function  { (v: number): Node<"i32">; (x: ReadonlyNode<ScalarCastSource>): Node<"i32">; }
src/core/ir/node.ts#insideRange  const  (x: ReadonlyNode<ScalarKey>, lo: number | ReadonlyNode<ScalarKey>, hi: number | ReadonlyNode<ScalarKey>) => Node<"bool">
src/core/ir/node.ts#installStmtSink  const  (s: StmtSink) => void
src/core/ir/node.ts#inverseSqrt  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#isNodeValue  const  (v: unknown) => v is ReadonlyNode<string>
src/core/ir/node.ts#length  function  { <K extends `vec${number}<f64>`>(v: ReadonlyNode<K>): Node<"f64">; <K extends `vec${number}<f32>`>(v: ReadonlyNode<K>): Node<"f32">; }
src/core/ir/node.ts#lift  function  (x: NodeLike) => ReadonlyNode<string>
src/core/ir/node.ts#log  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#log2  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#madd  const  <K extends string>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>, c: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#mat2f64  const  (cols_0: Mat64Col<2>, cols_1: Mat64Col<2>) => Node<"mat2x2<f64>">
src/core/ir/node.ts#mat3f64  const  (cols_0: Mat64Col<3>, cols_1: Mat64Col<3>, cols_2: Mat64Col<3>) => Node<"mat3x3<f64>">
src/core/ir/node.ts#mat4f64  const  (cols_0: Mat64Col<4>, cols_1: Mat64Col<4>, cols_2: Mat64Col<4>, cols_3: Mat64Col<4>) => Node<"mat4x4<f64>">
src/core/ir/node.ts#matchEnum  function  <M extends Record<string, number>, R extends string>(scrutinee: ReadonlyNode<ScalarKey>, e: EnumU32<M>, arms: { readonly [K in keyof M]: () => ReadonlyNode<R>; }) => Node<R>
src/core/ir/node.ts#matchExpr  function  <S extends ScalarKey, R extends string>(scrutinee: ReadonlyNode<S>, cases: readonly (readonly [caseValue: number, value: ReadonlyNode<R> | (() => ReadonlyNode<R>)])[], default_: ReadonlyNode<R> | (() => ReadonlyNode<R>)) => Node<R>
src/core/ir/node.ts#max  const  <K extends FloatKey | Float64Key | IntKey>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#member  const  <T extends ShaderType>(base: ReadonlyNode<string>, name: string, type: T) => Node<KeyOf<T>>
src/core/ir/node.ts#min  const  <K extends FloatKey | Float64Key | IntKey>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#mix  function  { <K extends FloatKey | Float64Key>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>, t: NoInfer<ArithArg<ElemKey<K>>>): Node<K>; <K extends 'f32' | 'f64' = "f32">(a: number, b: number | ReadonlyNode<K>, t: number | ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#mod  const  <K extends FloatKey | Float64Key>(x: ReadonlyNode<K>, y: NoInfer<ArithArg<K>>) => Node<K>
src/core/ir/node.ts#mul  function  { <E extends string, N extends number>(a: ReadonlyNode<E>, b: ReadonlyNode<`vec${N}<${E}>`>): Node<`vec${N}<${E}>`>; <K extends string>(a: ReadonlyNode<K>, b: ArithArg<K>): Node<K>; <K extends string>(a: number, b: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#mulMat64  const  <N extends 2 | 3 | 4>(a: ReadonlyNode<`mat${N}x${N}<f64>`>, b: ReadonlyNode<`mat${N}x${N}<f64>`>) => Node<`mat${N}x${N}<f64>`>
src/core/ir/node.ts#normalize  const  <K extends `vec${number}<f32>` | `vec${number}<f64>`>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#optBarrier  const  (v: number | ReadonlyNode<"f32">) => Node<"f32">
src/core/ir/node.ts#outsideRange  const  (x: ReadonlyNode<ScalarKey>, lo: number | ReadonlyNode<ScalarKey>, hi: number | ReadonlyNode<ScalarKey>) => Node<"bool">
src/core/ir/node.ts#overrideRef  function  <T extends ShaderType>(name: string, type: T) => ReadonlyNode<KeyOf<T>>
src/core/ir/node.ts#pack2x16float  const  (v: ReadonlyNode<"vec2<f32>">) => Node<"u32">
src/core/ir/node.ts#pack2x16snorm  const  (v: ReadonlyNode<"vec2<f32>">) => Node<"u32">
src/core/ir/node.ts#pack2x16unorm  const  (v: ReadonlyNode<"vec2<f32>">) => Node<"u32">
src/core/ir/node.ts#pack4x8unorm  const  (v: ReadonlyNode<"vec4<f32>">) => Node<"u32">
src/core/ir/node.ts#param  function  <T extends ShaderType>(name: string, type: T) => ReadonlyNode<KeyOf<T>>
src/core/ir/node.ts#pow  function  { <K extends FloatKey | Float64Key>(a: ReadonlyNode<K>, b: NoInfer<ArithArg<K>>): Node<K>; <K extends 'f32' | 'f64'>(a: number, b: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#radians  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#round  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#saturate  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#select  function  { (cond: ReadonlyNode<"bool">, ifTrue: number, ifFalse: number): Node<"f32">; <R extends string>(cond: ReadonlyNode<"bool">, ifTrue: number | ReadonlyNode<R>, ifFalse: number | ReadonlyNode<R>): Node<R>; }
src/core/ir/node.ts#sign  const  <K extends "i32" | `vec${number}<i32>` | Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#sin  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#sinh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#smoothstep  function  { <K extends `vec${number}<f32>` | `vec${number}<f64>`>(e0: ReadonlyNode<K>, e1: ReadonlyNode<K>, x: ReadonlyNode<K>): Node<K>; <K extends 'f32' | 'f64' = "f32">(e0: number | ReadonlyNode<K>, e1: number | ReadonlyNode<K>, x: number | ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#sqrt  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#step  const  <K extends FloatKey | Float64Key>(edge: NoInfer<ArithArg<K>>, x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#sub  function  { <E extends string, N extends number>(a: ReadonlyNode<E>, b: ReadonlyNode<`vec${N}<${E}>`>): Node<`vec${N}<${E}>`>; <K extends string>(a: ReadonlyNode<K>, b: ArithArg<K>): Node<K>; <K extends string>(a: number, b: ReadonlyNode<K>): Node<K>; }
src/core/ir/node.ts#tan  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#tanh  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#textureDimensions  const  (tex: ReadonlyNode<TextureLoad2dKey | TextureLoadArrayKey>) => Node<"vec2<u32>">
src/core/ir/node.ts#textureLoad  function  { <K extends TextureLoad2dKey>(tex: ReadonlyNode<K>, coord: NodeLike, level: NodeLike): Node<TexelKey<K>>; <K extends TextureLoadArrayKey>(tex: ReadonlyNode<K>, coord: NodeLike, layer: number | ReadonlyNode<"i32" | "u32">, level: NodeLike): Node<TexelKey<K>>; }
src/core/ir/node.ts#textureNumLayers  const  (tex: ReadonlyNode<TextureLoadArrayKey>) => Node<"u32">
src/core/ir/node.ts#textureSample  function  { (tex: ReadonlyNode<"texture_2d<f32>">, smp: ReadonlyNode<"sampler">, uv: ReadonlyNode<"vec2<f32>">): Node<"vec4<f32>">; (tex: ReadonlyNode<"texture_2d_array<f32>">, smp: ReadonlyNode<"sampler">, uv: ReadonlyNode<"vec2<f32>">, layer: number | ReadonlyNode<"i32" | "u32">): Node<"vec4<f32>">; }
src/core/ir/node.ts#textureSampleLevel  function  { (tex: ReadonlyNode<"texture_2d<f32>">, smp: ReadonlyNode<"sampler">, uv: ReadonlyNode<"vec2<f32>">, level: number | ReadonlyNode<"f32">): Node<"vec4<f32>">; (tex: ReadonlyNode<"texture_2d_array<f32>">, smp: ReadonlyNode<"sampler">, uv: ReadonlyNode<"vec2<f32>">, layer: number | ReadonlyNode<"i32" | "u32">, level: number | ReadonlyNode<"f32">): Node<"vec4<f32>">; }
src/core/ir/node.ts#toF32  const  (x: number | ReadonlyNode<string>) => Node<"f32">
src/core/ir/node.ts#toF64  const  (x: number | ReadonlyNode<ScalarCastSource>) => Node<"f64">
src/core/ir/node.ts#toI32  const  (x: number | ReadonlyNode<string>) => Node<"i32">
src/core/ir/node.ts#toU32  const  (x: number | ReadonlyNode<string>) => Node<"u32">
src/core/ir/node.ts#transformMat4  const  (m: ReadonlyNode<"mat4x4<f32>">, v: ReadonlyNode<"vec4<f32>">) => Node<"vec4<f32>">
src/core/ir/node.ts#transformMat64  const  <N extends 2 | 3 | 4>(m: ReadonlyNode<`mat${N}x${N}<f64>`>, v: ReadonlyNode<`vec${N}<f64>`>) => Node<`vec${N}<f64>`>
src/core/ir/node.ts#transpose64  const  <N extends 2 | 3 | 4>(m: ReadonlyNode<`mat${N}x${N}<f64>`>) => Node<`mat${N}x${N}<f64>`>
src/core/ir/node.ts#trunc  const  <K extends Float64Key | FloatKey>(x: ReadonlyNode<K>) => Node<K>
src/core/ir/node.ts#u32  function  { (v: number): Node<"u32">; (x: ReadonlyNode<ScalarCastSource>): Node<"u32">; }
src/core/ir/node.ts#unpack2x16float  const  (v: ReadonlyNode<"u32">) => Node<"vec2<f32>">
src/core/ir/node.ts#unpack2x16snorm  const  (v: ReadonlyNode<"u32">) => Node<"vec2<f32>">
src/core/ir/node.ts#unpack2x16unorm  const  (v: ReadonlyNode<"u32">) => Node<"vec2<f32>">
src/core/ir/node.ts#unpack4x8unorm  const  (v: ReadonlyNode<"u32">) => Node<"vec4<f32>">
src/core/ir/node.ts#vec2  const  (...a: NodeLike[]) => Node<"vec2<f32>">
src/core/ir/node.ts#vec2f64  const  (...a: Vec64Arg[]) => Node<"vec2<f64>">
src/core/ir/node.ts#vec2i  const  (...a: NodeLike[]) => Node<"vec2<i32>">
src/core/ir/node.ts#vec2u  const  (...a: NodeLike[]) => Node<"vec2<u32>">
src/core/ir/node.ts#vec3  const  (...a: NodeLike[]) => Node<"vec3<f32>">
src/core/ir/node.ts#vec3f64  const  (...a: Vec64Arg[]) => Node<"vec3<f64>">
src/core/ir/node.ts#vec3i  const  (...a: NodeLike[]) => Node<"vec3<i32>">
src/core/ir/node.ts#vec3u  const  (...a: NodeLike[]) => Node<"vec3<u32>">
src/core/ir/node.ts#vec4  const  (...a: NodeLike[]) => Node<"vec4<f32>">
src/core/ir/node.ts#vec4f64  const  (...a: Vec64Arg[]) => Node<"vec4<f64>">
src/core/ir/node.ts#vec4i  const  (...a: NodeLike[]) => Node<"vec4<i32>">
src/core/ir/node.ts#vec4u  const  (...a: NodeLike[]) => Node<"vec4<u32>">
src/core/ir/nodes.ts#ASSEMBLED_AS  const  typeof ASSEMBLED_AS
src/core/ir/nodes.ts#Expr  type  { readonly op: "lit"; readonly type: ShaderType; readonly value: number | boolean; } | { readonly op: "constref"; readonly type: ShaderType; readonly name: string; } | { readonly op: "overrideref"; readonly type: ShaderType; readonly name: string; } | { readonly op: "externref"; readonly type: ShaderType; readonly name: string; } | { readonly op: "param"; readonly type: ShaderType; readonly name: string; readonly span?: SourceSpan; } | { readonly op: "varref"; readonly type: ShaderType; readonly name: string; readonly span?: SourceSpan; } | { readonly op: "binop"; readonly type: ShaderType; readonly bop: BinOp; readonly a: Expr; readonly b: Expr; } | { readonly op: "unop"; readonly type: ShaderType; readonly a: Expr; } | { readonly op: "compare"; readonly type: ShaderType; readonly cop: CmpOp; readonly a: Expr; readonly b: Expr; } | { readonly op: "logical"; readonly type: ShaderType; readonly lop: LogOp; readonly a: Expr; readonly b: Expr; } | { readonly op: "call"; readonly type: ShaderType; readonly fn: string; readonly args: readonly Expr[]; readonly declRef?: FuncDecl; readonly host?: true; readonly span?: SourceSpan; readonly labels?: readonly (string | number)[]; } | { readonly op: "member"; readonly type: ShaderType; readonly base: Expr; readonly field: string; } | { readonly op: "construct"; readonly type: ShaderType; readonly args: readonly Expr[]; } | { readonly op: "select"; readonly type: ShaderType; readonly cond: Expr; readonly ifTrue: Expr; readonly ifFalse: Expr; } | { readonly op: "index"; readonly type: ShaderType; readonly base: Expr; readonly idx: Expr; readonly span?: SourceSpan; } | { readonly op: "matchExpr"; readonly type: ShaderType; readonly scrutinee: Expr; readonly cases: readonly (readonly [number, Expr])[]; readonly default: Expr; }
src/core/ir/nodes.ts#FuncDecl  interface  { [ASSEMBLED_AS]?: string; allowEarlyReturn?: boolean; attrs?: readonly string[]; body: readonly Stmt[]; kernel?: boolean; lintDisable?: readonly string[]; name: string; nameSpan?: SourceSpan; opaque?: boolean; params: readonly { name: string; type: ShaderType; builtin?: string; location?: number; interpolate?: string; attr?: string; mode?: "inout"; }[]; portable?: boolean; ret: ShaderType; retAttr?: string; retBuiltin?: string; span?: SourceSpan; stage?: "compute" | "fragment" | "vertex"; workgroupShape?: WorkgroupShape; workgroupSize?: number; workgroupSizeOverrides?: readonly [string, string, string] }
src/core/ir/nodes.ts#ModuleDecl  interface  { bindings: readonly BindingDecl[]; consts: readonly ConstDecl[]; diagnostics?: readonly DiagnosticDirective[]; enables?: readonly DeclarableCapability[]; externs?: readonly (ExternFnDecl | ExternVarDecl)[]; funcs: readonly FuncDecl[]; overrides?: readonly OverrideDecl[]; structs: readonly StructDecl[]; vars?: readonly ModuleVarDecl[] }
src/core/ir/nodes.ts#Stmt  type  { readonly s: "let"; readonly name: string; readonly expr: Expr; readonly span?: SourceSpan; } | { readonly s: "var"; readonly name: string; readonly type: ShaderType; readonly init?: Expr; readonly span?: SourceSpan; } | { readonly s: "assign"; readonly target: Expr; readonly expr: Expr; readonly span?: SourceSpan; } | { readonly s: "assignOp"; readonly target: Expr; readonly bop: BinOp; readonly expr: Expr; readonly span?: SourceSpan; } | { readonly s: "if"; readonly arms: readonly { readonly cond: Expr; readonly body: readonly Stmt[]; }[]; readonly elseBody?: readonly Stmt[]; readonly span?: SourceSpan; } | { readonly s: "return"; readonly expr?: Expr; readonly span?: SourceSpan; } | { readonly s: "for"; readonly init: Stmt; readonly cond: Expr; readonly update: Stmt; readonly body: readonly Stmt[]; readonly counted?: { readonly name: string; readonly op: "add" | "div" | "mul"; readonly step: number; readonly start?: number; readonly bound?: number; readonly trips?: number; }; readonly span?: SourceSpan; } | { readonly s: "switch"; readonly scrut: Expr; readonly cases: readonly { readonly values: readonly number[]; readonly body: readonly Stmt[]; }[]; readonly defaultBody?: readonly Stmt[]; readonly span?: SourceSpan; } | { readonly s: "break"; readonly span?: SourceSpan; } | { readonly s: "continue"; readonly span?: SourceSpan; } | { readonly s: "discard"; readonly span?: SourceSpan; } | { readonly s: "call"; readonly expr: Expr; readonly span?: SourceSpan; } | { readonly s: "placeholder"; readonly tag: string; readonly span?: SourceSpan; } | { readonly s: "raw"; readonly wgsl: string; readonly glsl?: string; readonly span?: SourceSpan; } | { readonly s: "raw"; readonly wgsl?: string; readonly glsl: string; readonly span?: SourceSpan; }
src/core/ir/nodes/capabilities.ts#ALL_CAPABILITIES  const  readonly ["storageBuffer", "compute", "msaaTextureLoad", "storageTexture", "texture1d", "textureCubeArray", "textureGather", "f16", "subgroups", "clipDistances", "primitiveIndex", "dualSourceBlending", "floatRenderTarget", "float32Blend", "float32Filterable", "multiview", "bgra8unormStorage", "packed4x8Dot", "atomicVec2uMinMax"]
src/core/ir/nodes/capabilities.ts#Capability  type  "atomicVec2uMinMax" | "bgra8unormStorage" | "clipDistances" | "compute" | "dualSourceBlending" | "f16" | "float32Blend" | "float32Filterable" | "floatRenderTarget" | "msaaTextureLoad" | "multiview" | "packed4x8Dot" | "primitiveIndex" | "storageBuffer" | "storageTexture" | "subgroups" | "texture1d" | "textureCubeArray" | "textureGather"
src/core/ir/nodes/capabilities.ts#DeclarableCapability  type  "clipDistances" | "dualSourceBlending" | "f16" | "float32Blend" | "float32Filterable" | "floatRenderTarget" | "multiview" | "primitiveIndex" | "subgroups"
src/core/ir/nodes/const-decl.ts#ConstDecl  interface  { cpuValue: number; name: string; type: ShaderType; valueExpr?: Expr; wgslValue: number }
src/core/ir/nodes/entry-and-directive.ts#DiagnosticDirective  interface  { rule: string; severity: "error" | "info" | "off" | "warning" }
src/core/ir/nodes/entry-and-directive.ts#EntryParam  interface  { builtin?: string; location?: number; name: string; type: ShaderType }
src/core/ir/nodes/entry-and-directive.ts#WorkgroupShape  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<number>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => number; concat: { (...items: ConcatArray<number>[]): number[]; (...items: (number | ConcatArray<number>)[]): number[]; }; entries: () => ArrayIterator<[number, number]>; every: { <S extends number>(predicate: (value: number, index: number, array: readonly number[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: number, index: number, array: readonly number[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends number>(predicate: (value: number, index: number, array: readonly number[]) => value is S, thisArg?: any): S[]; (predicate: (value: number, index: number, array: readonly number[]) => unknown, thisArg?: any): number[]; }; find: { <S extends number>(predicate: (value: number, index: number, obj: readonly number[]) => value is S, thisArg?: any): S; (predicate: (value: number, index: number, obj: readonly number[]) => unknown, thisArg?: any): number; }; findIndex: (predicate: (value: number, index: number, obj: readonly number[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: number, index: number, array: number[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: number, index: number, array: readonly number[]) => void, thisArg?: any) => void; includes: (searchElement: number, fromIndex?: number) => boolean; indexOf: (searchElement: number, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: number, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: number, index: number, array: readonly number[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: readonly number[]) => number): number; (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: readonly number[]) => number, initialValue: number): number; <U>(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: readonly number[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: readonly number[]) => number): number; (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: readonly number[]) => number, initialValue: number): number; <U>(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: readonly number[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => number[]; some: (predicate: (value: number, index: number, array: readonly number[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<number> }
src/core/ir/nodes/function-readers.ts#stageOf  const  (f: Pick<FuncDecl, "attrs" | "stage">) => "compute" | "fragment" | "vertex"
src/core/ir/nodes/function-readers.ts#workgroupShapeOf  const  (f: Pick<FuncDecl, "attrs" | "workgroupShape" | "workgroupSize">) => WorkgroupShape
src/core/ir/nodes/function-readers.ts#workgroupSizeOf  const  (f: Pick<FuncDecl, "attrs" | "workgroupSize">) => number
src/core/ir/nodes/host-interface-decls.ts#AddressSpace  type  "storage" | "uniform"
src/core/ir/nodes/host-interface-decls.ts#BindingDecl  interface  { access?: "read" | "read_write"; binding: number; declaration?: ResourceDeclaration; glsl?: "loose" | "std140-block"; group: number; name: string; owner?: "host" | "module"; precision?: "highp" | "lowp" | "mediump"; space: AddressSpace; type: ShaderType }
src/core/ir/nodes/host-interface-decls.ts#ExternFnDecl  interface  { kind: "function"; name: string; params: readonly { readonly name: string; readonly type: ShaderType; }[]; pure?: boolean; ret: ShaderType; spelling?: { readonly wgsl?: string; readonly glsl?: string; } }
src/core/ir/nodes/host-interface-decls.ts#ExternVarDecl  interface  { name: string; spelling?: { readonly wgsl?: string; readonly glsl?: string; }; stage?: "compute" | "fragment" | "vertex"; type: ShaderType }
src/core/ir/nodes/host-interface-decls.ts#OverrideDecl  interface  { default: boolean | number; name: string; type: ShaderType }
src/core/ir/nodes/module-var-decl.ts#ModuleVarDecl  interface  { init?: Expr; name: string; space: "private" | "workgroup"; type: ShaderType }
src/core/ir/nodes/operators.ts#BinOp  type  "%" | "&" | "*" | "+" | "-" | "/" | "<<" | ">>" | "^" | "|"
src/core/ir/nodes/operators.ts#CmpOp  type  "!=" | "<" | "<=" | "==" | ">" | ">="
src/core/ir/nodes/operators.ts#LogOp  type  "&&" | "||"
src/core/ir/nodes/raw-stmt.ts#RawPayload  type  { readonly wgsl: string; readonly glsl?: string; } | { readonly wgsl?: string; readonly glsl: string; }
src/core/ir/nodes/raw-stmt.ts#RawStmt  type  { readonly s: "raw"; readonly wgsl: string; readonly glsl?: string; readonly span?: SourceSpan; } | { readonly s: "raw"; readonly wgsl?: string; readonly glsl: string; readonly span?: SourceSpan; }
src/core/ir/nodes/struct-decl.ts#StructDecl  interface  { fields: readonly StructField[]; name: string }
src/core/ir/nodes/struct-decl.ts#StructField  interface  { align?: number; attr?: string; blendSrc?: number; builtin?: string; interpolate?: string; location?: number; name: string; size?: number; type: ShaderType }
src/core/ir/span.ts#SourceSpan  interface  { character: number; endCharacter: number; endLine: number; file: string; length: number; line: number; start: number }
src/core/ir/span.ts#sourceSpanOf  function  (node: FuncDecl | Expr | Stmt) => SourceSpan
src/core/ir/types.ts#typeEq  function  (a: ShaderType, b: ShaderType) => boolean
src/core/ir/types.ts#typeKey  function  (t: ShaderType) => string
src/core/ir/types/cas-result.ts#CAS_RESULT_STRUCTS  const  readonly { readonly name: string; readonly fields: readonly { readonly name: string; readonly type: ShaderType; }[]; }[]
src/core/ir/types/cas-result.ts#casResultT  const  (elem: "i32" | "u32") => ShaderType
src/core/ir/types/composite-types.ts#arrayT  const  <E extends ShaderType, S extends number | undefined = undefined>(elem: E, size?: S) => { readonly kind: "array"; readonly elem: E; readonly size: S; }
src/core/ir/types/composite-types.ts#structT  const  <N extends string>(name: N) => { readonly kind: "struct"; readonly name: N; }
src/core/ir/types/f64-types.ts#f64T  const  { readonly kind: "f64"; }
src/core/ir/types/f64-types.ts#mat2f64T  const  { readonly kind: "mat"; readonly cols: 2; readonly rows: 2; readonly elem: "f64"; }
src/core/ir/types/f64-types.ts#mat3f64T  const  { readonly kind: "mat"; readonly cols: 3; readonly rows: 3; readonly elem: "f64"; }
src/core/ir/types/f64-types.ts#mat4f64T  const  { readonly kind: "mat"; readonly cols: 4; readonly rows: 4; readonly elem: "f64"; }
src/core/ir/types/f64-types.ts#vec2f64T  const  { readonly kind: "vec64"; readonly n: 2; }
src/core/ir/types/f64-types.ts#vec3f64T  const  { readonly kind: "vec64"; readonly n: 3; }
src/core/ir/types/f64-types.ts#vec4f64T  const  { readonly kind: "vec64"; readonly n: 4; }
src/core/ir/types/key-of.ts#ArrayElemKey  type  K extends `array<${infer Inner}>` ? DropArraySize<Inner> : never
src/core/ir/types/key-of.ts#ElemKey  type  K extends `vec${number}<${infer E}>` ? E : K
src/core/ir/types/key-of.ts#KeyOf  type  T extends { kind: "scalar"; scalar: infer S extends string; } ? S : T extends { kind: "f64"; } ? "f64" : T extends { kind: "vec64"; n: infer N extends number; } ? `vec${N}<f64>` : T extends { kind: "vec"; n: infer N extends number; elem: infer E extends string; } ? `vec${N}<${E}>` : T extends { kind: "mat"; cols: infer C extends number; rows: infer R extends number; elem: infer E extends string; } ? `mat${C}x${R}<${E}>` : T extends { kind: "struct"; name: infer N extends string; } ? `struct:${N}` : T extends { kind: "array"; elem: infer E; size: infer S; } ? S extends number ? `array<${KeyOf<E>},${S}>` : `array<${KeyOf<E>}>` : T extends { kind: "atomic"; elem: infer E extends string; } ? `atomic<${E}>` : T extends { kind: "void"; } ? "void" : T extends { kind: "texture"; dim: "2d-ms"; elem: infer E extends string; } ? `texture_multisampled_2d<${E}>` : T extends { kind: "texture"; dim: "2d-array"; elem: infer E extends string; } ? `texture_2d_array<${E}>` : T extends { kind: "texture"; dim: "2d"; elem: infer E extends string; } ? `texture_2d<${E}>` : T extends { kind: "texture"; dim: "cube"; elem: infer E extends string; } ? `texture_cube<${E}>` : T extends { kind: "texture"; dim: "3d"; elem: infer E extends string; } ? `texture_3d<${E}>` : T extends { kind: "texture"; dim: "1d"; elem: infer E extends string; } ? `texture_1d<${E}>` : T extends { kind: "texture"; dim: "cube-array"; elem: infer E extends string; } ? `texture_cube_array<${E}>` : T extends { kind: "sampler"; } ? "sampler" : string
src/core/ir/types/key-of.ts#ScalarKey  type  "f32" | "i32" | "u32"
src/core/ir/types/matrix-types.ts#mat4x4fT  const  { readonly kind: "mat"; readonly cols: 4; readonly rows: 4; readonly elem: "f32"; }
src/core/ir/types/matrix-types.ts#matT  const  (cols: 2 | 3 | 4, rows: 2 | 3 | 4, elem?: "f32" | "f64") => { readonly kind: "mat"; readonly cols: 2 | 3 | 4; readonly rows: 2 | 3 | 4; readonly elem: "f32" | "f64"; }
src/core/ir/types/predicates.ts#isF64  const  (t: ShaderType) => t is { readonly kind: "f64"; }
src/core/ir/types/predicates.ts#isMat  const  (t: ShaderType) => t is { readonly kind: "mat"; readonly cols: 2 | 3 | 4; readonly rows: 2 | 3 | 4; readonly elem: "f32" | "f64"; }
src/core/ir/types/predicates.ts#isMat64  const  (t: ShaderType) => t is { readonly kind: "mat"; readonly cols: 2 | 3 | 4; readonly rows: 2 | 3 | 4; readonly elem: "f32" | "f64"; } & { elem: "f64"; }
src/core/ir/types/predicates.ts#isScalar  const  (t: ShaderType) => t is { readonly kind: "scalar"; readonly scalar: Scalar; }
src/core/ir/types/predicates.ts#isVec  const  (t: ShaderType) => t is { readonly kind: "vec"; readonly n: 2 | 3 | 4; readonly elem: "bool" | "f32" | "i32" | "u32"; }
src/core/ir/types/predicates.ts#isVec64  const  (t: ShaderType) => t is { readonly kind: "vec64"; readonly n: 2 | 3 | 4; }
src/core/ir/types/scalar-types.ts#atomicI32T  const  { readonly kind: "atomic"; readonly elem: "i32"; }
src/core/ir/types/scalar-types.ts#atomicU32T  const  { readonly kind: "atomic"; readonly elem: "u32"; }
src/core/ir/types/scalar-types.ts#boolT  const  { readonly kind: "scalar"; readonly scalar: "bool"; }
src/core/ir/types/scalar-types.ts#f32T  const  { readonly kind: "scalar"; readonly scalar: "f32"; }
src/core/ir/types/scalar-types.ts#i32T  const  { readonly kind: "scalar"; readonly scalar: "i32"; }
src/core/ir/types/scalar-types.ts#u32T  const  { readonly kind: "scalar"; readonly scalar: "u32"; }
src/core/ir/types/scalar-types.ts#voidT  const  { readonly kind: "void"; }
src/core/ir/types/shader-type.ts#Scalar  type  "bool" | "f32" | "i32" | "u32"
src/core/ir/types/shader-type.ts#ShaderType  type  { readonly kind: "scalar"; readonly scalar: Scalar; } | { readonly kind: "f64"; } | { readonly kind: "vec64"; readonly n: 2 | 3 | 4; } | { readonly kind: "vec"; readonly n: 2 | 3 | 4; readonly elem: "bool" | "f32" | "i32" | "u32"; } | { readonly kind: "mat"; readonly cols: 2 | 3 | 4; readonly rows: 2 | 3 | 4; readonly elem: "f32" | "f64"; } | { readonly kind: "struct"; readonly name: string; } | { readonly kind: "array"; readonly elem: ShaderType; readonly size?: number; readonly sizeOverride?: string; } | { readonly kind: "atomic"; readonly elem: "i32" | "u32" | "vec2u"; } | { readonly kind: "texture"; readonly dim: "1d" | "2d" | "2d-array" | "2d-ms" | "3d" | "cube" | "cube-array"; readonly elem: TextureElem; } | { readonly kind: "storage-texture"; readonly dim: "2d" | "2d-array" | "3d"; readonly format: StorageTextureFormat; readonly access: StorageTextureAccess; } | { readonly kind: "depth-texture"; readonly dim: "2d" | "2d-array" | "2d-ms" | "cube" | "cube-array"; } | { readonly kind: "sampler"; } | { readonly kind: "sampler-comparison"; } | { readonly kind: "collection"; readonly key: "f32" | "i32" | "u32"; readonly value?: ShaderType; } | { readonly kind: "void"; }
src/core/ir/types/storage-texture.ts#ALL_STORAGE_TEXTURE_FORMATS  const  readonly ["rgba8unorm", "rgba8snorm", "rgba8uint", "rgba8sint", "rgba16uint", "rgba16sint", "rgba16float", "r32uint", "r32sint", "r32float", "rg32uint", "rg32sint", "rg32float", "rgba32uint", "rgba32sint", "rgba32float", "bgra8unorm"]
src/core/ir/types/storage-texture.ts#READ_WRITE_STORAGE_FORMATS  const  readonly ["r32uint", "r32sint", "r32float"]
src/core/ir/types/storage-texture.ts#StorageTextureAccess  type  "read" | "read_write" | "write"
src/core/ir/types/storage-texture.ts#StorageTextureFormat  type  "bgra8unorm" | "r32float" | "r32sint" | "r32uint" | "rg32float" | "rg32sint" | "rg32uint" | "rgba16float" | "rgba16sint" | "rgba16uint" | "rgba32float" | "rgba32sint" | "rgba32uint" | "rgba8sint" | "rgba8snorm" | "rgba8uint" | "rgba8unorm"
src/core/ir/types/storage-texture.ts#TextureElem  type  "f32" | "i32" | "u32"
src/core/ir/types/storage-texture.ts#WRITE_ONLY_STORAGE_FORMATS  const  readonly ["bgra8unorm"]
src/core/ir/types/storage-texture.ts#storageFormatFeature  const  (format: StorageTextureFormat) => string
src/core/ir/types/storage-texture.ts#storageTexel  const  (format: StorageTextureFormat) => TextureElem
src/core/ir/types/storage-texture.ts#storageTextureLayoutAccess  const  (access: StorageTextureAccess) => "read-only" | "read-write" | "write-only"
src/core/ir/types/texture-types.ts#samplerComparisonT  const  { readonly kind: "sampler-comparison"; }
src/core/ir/types/texture-types.ts#samplerT  const  { readonly kind: "sampler"; }
src/core/ir/types/texture-types.ts#texture1dfT  const  { readonly kind: "texture"; readonly dim: "1d"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#texture2dArrayfT  const  { readonly kind: "texture"; readonly dim: "2d-array"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#texture2dArrayiT  const  { readonly kind: "texture"; readonly dim: "2d-array"; readonly elem: "i32"; }
src/core/ir/types/texture-types.ts#texture2dArrayuT  const  { readonly kind: "texture"; readonly dim: "2d-array"; readonly elem: "u32"; }
src/core/ir/types/texture-types.ts#texture2dMsfT  const  { readonly kind: "texture"; readonly dim: "2d-ms"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#texture2dfT  const  { readonly kind: "texture"; readonly dim: "2d"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#texture2diT  const  { readonly kind: "texture"; readonly dim: "2d"; readonly elem: "i32"; }
src/core/ir/types/texture-types.ts#texture2duT  const  { readonly kind: "texture"; readonly dim: "2d"; readonly elem: "u32"; }
src/core/ir/types/texture-types.ts#texture3dfT  const  { readonly kind: "texture"; readonly dim: "3d"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#textureCubeArrayfT  const  { readonly kind: "texture"; readonly dim: "cube-array"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#textureCubefT  const  { readonly kind: "texture"; readonly dim: "cube"; readonly elem: "f32"; }
src/core/ir/types/texture-types.ts#textureDepth2dArrayT  const  { readonly kind: "depth-texture"; readonly dim: "2d-array"; }
src/core/ir/types/texture-types.ts#textureDepth2dT  const  { readonly kind: "depth-texture"; readonly dim: "2d"; }
src/core/ir/types/texture-types.ts#textureDepthCubeArrayT  const  { readonly kind: "depth-texture"; readonly dim: "cube-array"; }
src/core/ir/types/texture-types.ts#textureDepthCubeT  const  { readonly kind: "depth-texture"; readonly dim: "cube"; }
src/core/ir/types/texture-types.ts#textureDepthMultisampled2dT  const  { readonly kind: "depth-texture"; readonly dim: "2d-ms"; }
src/core/ir/types/vector-types.ts#vec2bT  const  { readonly kind: "vec"; readonly n: 2; readonly elem: "bool"; }
src/core/ir/types/vector-types.ts#vec2fT  const  { readonly kind: "vec"; readonly n: 2; readonly elem: "f32"; }
src/core/ir/types/vector-types.ts#vec2iT  const  { readonly kind: "vec"; readonly n: 2; readonly elem: "i32"; }
src/core/ir/types/vector-types.ts#vec2uT  const  { readonly kind: "vec"; readonly n: 2; readonly elem: "u32"; }
src/core/ir/types/vector-types.ts#vec3bT  const  { readonly kind: "vec"; readonly n: 3; readonly elem: "bool"; }
src/core/ir/types/vector-types.ts#vec3fT  const  { readonly kind: "vec"; readonly n: 3; readonly elem: "f32"; }
src/core/ir/types/vector-types.ts#vec3iT  const  { readonly kind: "vec"; readonly n: 3; readonly elem: "i32"; }
src/core/ir/types/vector-types.ts#vec3uT  const  { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }
src/core/ir/types/vector-types.ts#vec4bT  const  { readonly kind: "vec"; readonly n: 4; readonly elem: "bool"; }
src/core/ir/types/vector-types.ts#vec4fT  const  { readonly kind: "vec"; readonly n: 4; readonly elem: "f32"; }
src/core/ir/types/vector-types.ts#vec4iT  const  { readonly kind: "vec"; readonly n: 4; readonly elem: "i32"; }
src/core/ir/types/vector-types.ts#vec4uT  const  { readonly kind: "vec"; readonly n: 4; readonly elem: "u32"; }
src/core/manifest-types.ts#Pack  interface  { [entryBindings]?: E; atomicFallback?: PackAtomicFallback; bindings: readonly PackBinding[]; compiler: string; console?: PackConsole; emit?: { readonly level?: "O0" | "O1" | "O2"; readonly parens?: "full" | "minimal"; readonly fp64Flavor?: "float" | "integer"; }; entries: readonly PackEntry[]; features: readonly string[]; file?: string; gl?: { readonly vertices?: Readonly<Record<string, PackGlVertex | { readonly none: string; }>>; readonly draws?: Readonly<Record<string, PackGlDraw | { readonly none: string; }>>; readonly computes?: Readonly<Record<string, PackGlCompute | { readonly none: string; }>>; }; glsl?: { readonly vertex: string; readonly fragment: string; }; ir?: PortableIr; optionalFeatures?: readonly string[]; overrides: readonly PackOverride[]; requires?: readonly ExternRequirement[]; schema: 5; structs: readonly { readonly name: string; readonly emitted: string; readonly fields: readonly { name: string; emitted: string; type: string; }[]; readonly uniform?: StructLayout; readonly storage?: StructLayout; }[]; variants?: { readonly console?: PackConsole; }; vertexLayout?: GpuVertexLayout; wgsl: string }
src/core/manifest-types.ts#PackBinding  interface  { access?: "read" | "read_write"; binding: number; dataTexture?: PackDataTexture; emitted: string; emittedGlsl?: string; group: number; injected?: true; layout?: PackLayout; name: string; noLayout?: string; resource: PackResource; rule?: "std140" | "std430"; space: string; stages: readonly ("compute" | "fragment" | "vertex")[]; type: string }
src/core/manifest-types.ts#PackEntry  interface  { bindings?: readonly { readonly name: string; readonly writes: boolean; }[]; emitted: string; inputs?: readonly PackIo[]; line?: PackLine; name: string; outputs?: readonly PackIo[]; stage: string; vertex?: GpuVertexLayout; workgroupSize?: readonly [number, number, number]; workgroupSizeOverrides?: readonly [string, string, string] }
src/core/manifest-types.ts#PackGlCompute  interface  { barriers: Readonly<Record<number, { readonly fn: string; readonly line: string; }>>; countWord: number; cuts: Readonly<Record<number, "atomic" | "barrier" | "log">>; done: number; entry: string; init: readonly (readonly [number, readonly number[]])[]; keysAt: number; layout: { readonly width: number; readonly layerRows: number; }; lengthWords: Readonly<Record<string, number>>; pcWord: number; recordTexels: number; requestAt: number; requests: Readonly<Record<number, { readonly fn: string; readonly root: number; readonly elem: "i32" | "u32" | "vec2u"; readonly result?: number; readonly pair: boolean; }>>; roots: readonly { readonly name: string; readonly space: "storage" | "workgroup"; readonly fixed: number; readonly stride: number; readonly length?: string; }[]; sliceTexels: number; slices: number; storageTextures?: readonly { readonly name: string; readonly format: string; readonly access: "read" | "read_write" | "write"; readonly dim?: "2d-array" | "3d"; readonly texel: "float" | "sint" | "uint"; readonly size: string; }[]; textures?: readonly { readonly name: string; readonly sampler: string; readonly sample: "depth" | "float" | "sint" | "uint"; readonly dim?: "2d-array" | "3d" | "cube"; }[]; uniforms: readonly { readonly name: string; readonly block: string; readonly layout: PackLayout; }[]; valuesAt: number; varyings: readonly string[]; vertex: string; workgroupSize: readonly [number, number, number] }
src/core/manifest.ts#PackOptions  interface  { console?: "never" | boolean; emit?: EmitOptions & { readonly level?: OptLevel; }; ir?: boolean }
src/core/measure.ts#EmitProfile  interface  { passes: readonly PassTiming[]; stages: readonly StageTiming[]; target: "glsl-es300" | "wgsl"; totalMs: number }
src/core/measure.ts#EmitSize  interface  { chars: number; lines: number }
src/core/measure.ts#OpCount  interface  { arith: number; calls: number; total: number }
src/core/measure.ts#OptimizerReport  interface  { ops: { readonly o0: OpCount; readonly o2: OpCount; readonly savedCalls: number; readonly savedArith: number; }; size: { readonly o0: EmitSize; readonly o2: EmitSize; readonly savedChars: number; readonly savedLines: number; } }
src/core/measure.ts#PassTiming  interface  { ms: number; pass: string; runs: number }
src/core/measure.ts#StageTiming  interface  { ms: number; stage: string }
src/core/measure.ts#countOps  function  (m: ModuleDecl) => OpCount
src/core/measure.ts#emitSize  function  (code: string) => EmitSize
src/core/measure.ts#optimizerReport  function  (m: ModuleDecl) => OptimizerReport
src/core/measure.ts#profileEmit  function  (m: ModuleDecl, target?: "glsl-es300" | "wgsl") => EmitProfile
src/core/oracle.ts#CpuPrecision  type  "f32" | "f64"
src/core/oracle.ts#compileModule  function  (m: ModuleDecl, opts?: { gpuStubs?: boolean; precision?: CpuPrecision; consoleSink?: ConsoleSink; overrides?: Readonly<Record<string, CpuValue>>; externs?: Readonly<Record<string, number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)>>; }) => CpuModule
src/core/oracle/cpu-module.ts#CpuModule  interface  { dispatch: (entry: string, workgroups: WorkgroupCount) => DispatchReport; fns: Record<string, (...args: CpuValue[]) => CpuValue>; setBinding: (name: string, value: CpuValue) => void }
src/core/oracle/cpu-module.ts#DispatchReport  interface  { barrierPhases: number; invocations: number; workgroups: number }
src/core/passes/compose.ts#ComposeOptions  interface  { allowUnswapped?: boolean }
src/core/passes/compose.ts#composeModule  function  (m: ModuleDecl, swaps: Record<string, readonly Stmt[]>, opts?: ComposeOptions) => ModuleDecl
src/core/passes/determinism.ts#determinismReport  function  (m: ModuleDecl) => readonly DeterminismEntry[]
src/core/passes/determinism/accuracy.ts#accuracyOf  function  (op: string) => DeterminismAccuracy
src/core/passes/determinism/host.ts#HostDeterminismEntry  interface  { id: string; input: string; kind: "target"; member: string; note?: string; status: "held" | "open"; tiers: { readonly webgpu: string; readonly cpu: string; readonly webgl2: string; } }
src/core/passes/determinism/host.ts#hostDeterminism  const  readonly HostDeterminismEntry[]
src/core/passes/determinism/types.ts#DeterminismAccuracy  type  { readonly kind: "exact"; readonly note?: string; } | { readonly kind: "absolute" | "filtered" | "inherited" | "target" | "ulp" | "unbounded"; readonly bound: string; readonly note?: string; }
src/core/passes/determinism/types.ts#DeterminismEntry  interface  { accuracy: string; count: number; elem: "f32" | "f64"; kind: DeterminismKind; note?: string; op: string; where: readonly string[] }
src/core/passes/determinism/types.ts#DeterminismKind  type  "absolute" | "emulated" | "filtered" | "inherited" | "order" | "target" | "ulp" | "unbounded"
src/core/passes/force-inline.ts#InlineDecision  interface  { callSites: number; fn: string; growth: number; inlined: boolean; ops: number; reason: "inlined" | "not-inlinable" | "over-budget" }
src/core/passes/force-inline.ts#InlineOpaque  type  "all" | "keep" | "single-call"
src/core/passes/fp64-lower.ts#Fp64Flavor  type  "float" | "integer"
src/core/passes/fp64-lower.ts#Fp64LowerOptions  interface  { flavor?: Fp64Flavor }
src/core/passes/fp64-lower.ts#fp64Lower  function  (m: ModuleDecl, opts?: Fp64LowerOptions) => ModuleDecl
src/core/passes/grad-check.ts#GradCheckOptions  interface  { at: readonly (readonly unknown[])[]; custom?: Readonly<Record<string, string>>; h?: number; mode?: "forward" | "reverse"; tolerance?: number; wrt: readonly string[] | string }
src/core/passes/grad-check.ts#GradCheckResult  interface  { checked: number; ok: boolean; worst?: { readonly param: string; readonly point: number; readonly component: number; readonly output: number; readonly derivative: number; readonly difference: number; } }
src/core/passes/grad-check.ts#gradCheck  function  (m: ModuleDecl, fn: string, opts: GradCheckOptions) => GradCheckResult
src/core/passes/grad.ts#GradOptions  interface  { checkpoints?: number; custom?: Readonly<Record<string, string>>; direction?: readonly number[]; mode?: "forward" | "reverse"; name?: string }
src/core/passes/grad.ts#GradResult  interface  { adjoints?: Readonly<Record<string, string>>; module: ModuleDecl; name: string; tapeBytes?: number }
src/core/passes/grad.ts#grad  function  (m: ModuleDecl, fn: string, wrt: string | readonly string[], opts?: GradOptions) => GradResult
src/core/passes/lint/engine.ts#Diagnostic  interface  { code?: string; fn?: string; hint?: string; loc?: SourceLoc; message: string; ruleId: string; severity: "error" | "warning" }
src/core/passes/lint/engine.ts#LintConfig  interface  { options?: Readonly<Record<string, Readonly<Record<string, unknown>>>>; severity?: Readonly<Record<string, Severity>> }
src/core/passes/lint/engine.ts#LintSummary  interface  { byRule: Readonly<Record<string, number>>; errors: number; total: number; warnings: number }
src/core/passes/lint/engine.ts#Severity  type  "error" | "off" | "warning"
src/core/passes/lint/engine.ts#formatDiagnostics  function  (diags: readonly Diagnostic[]) => string
src/core/passes/lint/engine.ts#summarize  function  (diags: readonly Diagnostic[]) => LintSummary
src/core/passes/mangle.ts#MangleResult  interface  { module: ModuleDecl; renames: ReadonlyMap<string, string> }
src/core/passes/mangle.ts#mangleModule  function  (m: ModuleDecl) => MangleResult
src/core/passes/match-lower.ts#lowerModule  function  (m: ModuleDecl) => ModuleDecl
src/core/passes/opt/auto-vars.ts#autoVars  function  (m: ModuleDecl) => ModuleDecl
src/core/passes/opt/const-fold.ts#constFold  function  (m: ModuleDecl) => ModuleDecl
src/core/passes/opt/cse.ts#cse  function  (m: ModuleDecl) => ModuleDecl
src/core/passes/opt/optimize.ts#DEFAULT_PASSES  const  readonly OptPass[]
src/core/passes/opt/optimize.ts#OptLevel  type  "O0" | "O1" | "O2"
src/core/passes/opt/optimize.ts#fixpoint  function  (m: ModuleDecl, passes?: readonly OptPass[], maxIters?: number, onPass?: PassSink) => ModuleDecl
src/core/passes/opt/optimize.ts#optimize  function  (m: ModuleDecl, passes?: readonly OptPass[], onPass?: PassSink) => ModuleDecl
src/core/passes/rename-varrefs.ts#renameVarrefsInFunc  function  (f: FuncDecl, rename: (name: string) => string) => FuncDecl
src/core/passes/rename-varrefs.ts#rewriteExprsInFunc  function  (f: FuncDecl, rewrite: (e: Expr) => Expr) => FuncDecl
src/core/passes/required-caps.ts#assertCaps  function  (backend: Backend, m: ModuleDecl) => void
src/core/passes/required-caps.ts#requiredCaps  function  (m: ModuleDecl) => Capability[]
src/core/passes/single-exit.ts#checkSingleExit  function  (f: FuncDecl) => string[]
src/core/passes/stage-bindings.ts#EntryReach  interface  { bindings: Set<string>; fns: Set<string>; refs: RefSet }
src/core/passes/stage-bindings.ts#reachFrom  function  (m: ModuleDecl, entries: readonly FuncDecl[]) => EntryReach
src/core/passes/validate.ts#ValidationError  class  { cause?: unknown; code: string; diagnostics: readonly Diagnostic[]; hint?: string; loc?: SourceLoc; message: string; name: string; stack?: string }
src/core/passes/validate.ts#lintModule  function  (m: ModuleDecl, config?: LintConfig) => Diagnostic[]
src/core/passes/validate.ts#validate  function  (m: ModuleDecl) => void
src/core/reflect.ts#reflect  function  (m: ModuleDecl, opts?: ReflectOptions) => Reflection
src/core/reflect/bind-entry.ts#BindEntry  interface  { access?: "read" | "read_write"; binding: number; emitted: string; emittedGlsl?: string; glslBlock?: string; glslDataTexture?: "r32f" | "r32i" | "r32ui"; glslSpelling?: "loose" | "std140-block"; group: number; name: string; owner: "host" | "module"; resourceKind: ResourceKind; sampleType?: "depth" | "float" | "sint" | "uint" | "unfilterable-float"; samplerComparison?: true; samplerState?: SamplerState; space: AddressSpace; stages: readonly ("compute" | "fragment" | "vertex")[]; storageAccess?: "read-only" | "read-write" | "write-only"; storageFormat?: StorageTextureFormat; structEmitted?: string; structName?: string; textureDepth?: true; textureDim?: "1d" | "2d" | "2d-array" | "2d-ms" | "3d" | "cube" | "cube-array"; textureElem?: TextureElem; textureFormat?: string }
src/core/reflect/bind-entry.ts#BindGroup  interface  { entries: readonly BindEntry[]; group: number }
src/core/reflect/bind-entry.ts#ResourceKind  type  "sampler" | "storage-buffer" | "storage-texture" | "texture" | "uniform-buffer"
src/core/reflect/entry-types.ts#EntryInfo  interface  { emitted: string; inputs: readonly string[]; io: EntryIo; name: string; output: string; portable?: true; stage: "compute" | "fragment" | "vertex"; workgroupShape?: WorkgroupShape; workgroupSize?: number; workgroupSizeOverrides?: readonly [string, string, string] }
src/core/reflect/entry-types.ts#EntryIo  interface  { inputs: readonly EntryIoField[]; outputs: readonly EntryIoField[] }
src/core/reflect/entry-types.ts#EntryIoField  interface  { builtin?: string; emitted: string; emittedGlsl?: string; interpolate?: Interpolation; location?: number; name: string; type: string }
src/core/reflect/entry-types.ts#ExternRequirement  type  { readonly kind: "function"; readonly name: string; readonly wgsl: string; readonly glsl: string; readonly params: readonly { readonly name: string; readonly type: string; }[]; readonly result: string; } | { readonly kind: "global"; readonly name: string; readonly wgsl: string; readonly glsl: string; readonly type: string; readonly stage?: "compute" | "fragment" | "vertex"; }
src/core/reflect/entry-types.ts#OverrideInfo  interface  { default: boolean | number; emitted: string; emittedGlsl: string; name: string; type: string }
src/core/reflect/entry-types.ts#VertexAttr  interface  { emitted: string; emittedGlsl?: string; location: number; name: string; offset: number; type: string }
src/core/reflect/entry-types.ts#VertexLayout  interface  { arrayStride: number; attributes: readonly VertexAttr[] }
src/core/reflect/field-shape.ts#FieldShape  type  { readonly kind: "scalar"; readonly type: "f32" | "i32" | "u32"; } | { readonly kind: "vector"; readonly type: "f32" | "i32" | "u32"; readonly size: 2 | 3 | 4; } | { readonly kind: "matrix"; readonly columns: 2 | 3 | 4; readonly rows: 2 | 3 | 4; readonly columnStride: number; } | { readonly kind: "array"; readonly element: FieldShape; readonly length: number; readonly stride: number; } | { readonly kind: "struct"; readonly name: string; } | { readonly kind: "atomic"; readonly type: "i32" | "u32"; }
src/core/reflect/interpolation.ts#Interpolation  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<"center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; concat: { (...items: ConcatArray<"center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">[]): ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]; (...items: ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample" | ConcatArray<"center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">)[]): ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]; }; entries: () => ArrayIterator<[number, "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"]>; every: { <S extends "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">(predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">(predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => value is S, thisArg?: any): S[]; (predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => unknown, thisArg?: any): ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]; }; find: { <S extends "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample">(predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, obj: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => value is S, thisArg?: any): S; (predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, obj: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => unknown, thisArg?: any): "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; }; findIndex: (predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, obj: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => void, thisArg?: any) => void; includes: (searchElement: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", fromIndex?: number) => boolean; indexOf: (searchElement: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"): "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; (callbackfn: (previousValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", initialValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"): "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; <U>(callbackfn: (previousValue: U, currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"): "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; (callbackfn: (previousValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", initialValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"): "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"; <U>(callbackfn: (previousValue: U, currentValue: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", currentIndex: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]; some: (predicate: (value: "center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample", index: number, array: readonly ("center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample")[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<"center" | "centroid" | "either" | "first" | "flat" | "linear" | "perspective" | "sample"> }
src/core/reflect/layout.ts#FieldLayout  interface  { align: number; emitted: string; name: string; offset: number; shape?: FieldShape; size: number; type: string }
src/core/reflect/layout.ts#LayoutKind  type  "std140" | "std430"
src/core/reflect/layout.ts#StructLayout  interface  { align: number; emitted: string; fields: readonly FieldLayout[]; name: string; size: number }
src/core/reflect/layout.ts#typeLayout  function  (t: ShaderType, layout: LayoutKind, structs: ReadonlyMap<string, StructDecl>) => { size: number; align: number; }
src/core/reflect/layout.ts#wgslLayout  function  (struct: StructDecl, layout: LayoutKind, structs?: ReadonlyMap<string, StructDecl>) => StructLayout
src/core/reflect/reflection.ts#ReflectOptions  interface  { console?: "cpu" | "gpu"; fp64Flavor?: Fp64Flavor }
src/core/reflect/reflection.ts#Reflection  interface  { bindGroups: readonly BindGroup[]; entries: readonly EntryInfo[]; optionalFeatures: readonly Capability[]; overrides: readonly OverrideInfo[]; pairsUnknown?: true; requiredFeatures: readonly Capability[]; requiredLanguageFeatures: readonly LanguageFeature[]; requires: readonly ExternRequirement[]; samplerPairs: readonly SamplerPair[]; storage: readonly StructLayout[]; structs: readonly ReflectedStruct[]; uniforms: readonly StructLayout[]; vertex?: VertexLayout }
src/core/reflect/sampler-pairs.ts#SamplerPair  interface  { entry?: string; glsl?: string; sampler: string; texture: string }
src/core/reflect/structs.ts#ReflectedStruct  interface  { emitted: string; name: string; storage?: StructLayout; uniform?: StructLayout }
src/core/registry.ts#BuildRegistryOptions  interface  { imports?: readonly string[]; order?: readonly string[]; recordName?: string; regenerateWith?: string; stamp?: string; typeName?: string; valueType?: string }
src/core/registry.ts#BuiltRegistry  interface  { ids: readonly string[]; source: string }
src/core/registry.ts#RegistryEntry  interface  { exportName: string; id: string; importPath: string }
src/core/registry.ts#buildRegistry  function  (entries: readonly RegistryEntry[], opts?: BuildRegistryOptions) => BuiltRegistry
src/core/resident.ts#configure  function  (options: { readonly prefer?: readonly ("cpu" | "webgl2" | "webgpu")[]; readonly runtime?: { readonly device: object; }; readonly limits?: Readonly<Record<string, number>>; readonly features?: readonly string[]; readonly fp64Flavor?: "auto" | Fp64Flavor; }) => void
src/core/sampler-declaration.ts#ResourceDeclaration  interface  { addressModeU?: "clamp-to-edge" | "mirror-repeat" | "repeat"; addressModeV?: "clamp-to-edge" | "mirror-repeat" | "repeat"; addressModeW?: "clamp-to-edge" | "mirror-repeat" | "repeat"; compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; format?: string; lodMaxClamp?: number; lodMinClamp?: number; magFilter?: FilterMode; maxAnisotropy?: number; minFilter?: FilterMode; mipmapFilter?: FilterMode }
src/core/sampler-declaration.ts#SamplerState  interface  { addressModeU: "clamp-to-edge" | "mirror-repeat" | "repeat"; addressModeV: "clamp-to-edge" | "mirror-repeat" | "repeat"; addressModeW: "clamp-to-edge" | "mirror-repeat" | "repeat"; compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; lodMaxClamp: number; lodMinClamp: number; magFilter: FilterMode; maxAnisotropy: number; minFilter: FilterMode; mipmapFilter: FilterMode }
src/core/semantic-diff.ts#ClassifiedSemanticDiff  interface  { constants: readonly string[]; controlFlow: readonly string[]; explained: readonly ExplainedDiffEntry[]; interface: readonly string[]; resources: readonly string[] }
src/core/semantic-diff.ts#ExplainedDiffEntry  interface  { bucket: keyof SemanticDiff; line: string; transform: string }
src/core/semantic-diff.ts#SemanticAspect  type  "declOrder" | "names"
src/core/semantic-diff.ts#SemanticDiff  interface  { constants: readonly string[]; controlFlow: readonly string[]; interface: readonly string[]; resources: readonly string[] }
src/core/semantic-diff.ts#SemanticDiffBucket  type  keyof SemanticDiff
src/core/semantic-diff.ts#SemanticDiffOptions  interface  { ignore?: readonly SemanticAspect[]; transforms?: readonly EmitPlugin[] }
src/core/semantic-diff.ts#isSemanticallyEqual  const  (d: SemanticDiff) => boolean
src/core/semantic-diff.ts#semanticDiff  function  { (a: ModuleDecl, b: ModuleDecl, opts: SemanticDiffOptions & { readonly transforms: readonly EmitPlugin[]; }): ClassifiedSemanticDiff; (a: ModuleDecl, b: ModuleDecl, opts?: SemanticDiffOptions): SemanticDiff; }
src/core/sot.ts#ConstHandle  interface  { decl: ConstDecl; node: ReadonlyNode<KeyOf<T>> }
src/core/sot.ts#FieldSpec  interface  { attr: string; builtin?: string; interpolate?: string; location?: number; type: T }
src/core/sot.ts#FixedTypeBuiltinName  type  "frag_depth" | "front_facing" | "global_invocation_id" | "instance_index" | "local_invocation_id" | "local_invocation_index" | "num_subgroups" | "num_workgroups" | "position" | "primitive_index" | "sample_index" | "sample_mask" | "subgroup_id" | "subgroup_invocation_id" | "subgroup_size" | "vertex_index" | "workgroup_id"
src/core/sot.ts#HandleArray  interface  { count: number; element: H }
src/core/sot.ts#IoStruct  interface  { construct: (values: { readonly [K in keyof F]: ReadonlyNode<KeyOf<NonNullable<F[K]>["type"]>>; }) => Node<`struct:${N}`>; decl: StructDecl; of: { (node: Node<string>): { readonly [K in keyof F]-?: Node<KeyOf<NonNullable<F[K]>["type"]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; }; (node: ReadonlyNode<string>): { readonly [K in keyof F]-?: ReadonlyNode<KeyOf<NonNullable<F[K]>["type"]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; }; }; type: { readonly kind: "struct"; readonly name: N; }; var: (name?: string) => { readonly [K in keyof F]-?: Node<KeyOf<NonNullable<F[K]>["type"]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; } }
src/core/sot.ts#PlainStruct  interface  { construct: (values: { readonly [K in keyof F]: ReadonlyNode<KeyOf<F[K]>>; }) => Node<`struct:${N}`>; decl: StructDecl; get: <K extends keyof F & string>(node: ReadonlyNode<string>, field: K) => ReadonlyNode<KeyOf<F[K]>>; of: { (node: Node<string>): { readonly [K in keyof F]: Node<KeyOf<F[K]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; }; (node: ReadonlyNode<string>): { readonly [K in keyof F]: ReadonlyNode<KeyOf<F[K]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; }; }; type: { readonly kind: "struct"; readonly name: N; }; var: (name?: string) => { readonly [K in keyof F]: Node<KeyOf<F[K]>>; } & { readonly $: ReadonlyNode<`struct:${N}`>; } }
src/core/sot.ts#Resource  interface  { binding: BindingDecl; node: Node<KeyOf<T>> }
src/core/sot.ts#StorageBuffer  interface  { at: (i: number | ReadonlyNode<ScalarKey>) => A; binding: BindingDecl; elementDecl?: StructDecl; node: Node<string> }
src/core/sot.ts#TypeArray  interface  { count: number; elemType: T }
src/core/sot.ts#UniformStruct  interface  { binding: BindingDecl; decl: StructDecl; field: { readonly [K in keyof F]: UniformFieldNode<F[K]>; }; node: Node<string>; struct: StructDecl; type: ShaderType }
src/core/sot.ts#WGSL_BUILTIN_NAMES  const  readonly WgslBuiltinName[]
src/core/sot.ts#WGSL_BUILTIN_TYPES  const  { readonly vertex_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly instance_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly position: { readonly kind: "vec"; readonly n: 4; readonly elem: "f32"; }; readonly front_facing: { readonly kind: "scalar"; readonly scalar: "bool"; }; readonly frag_depth: { readonly kind: "scalar"; readonly scalar: "f32"; }; readonly sample_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly sample_mask: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly primitive_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly local_invocation_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly local_invocation_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly global_invocation_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly workgroup_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly num_workgroups: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly subgroup_invocation_id: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly subgroup_size: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly subgroup_id: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly num_subgroups: { readonly kind: "scalar"; readonly scalar: "u32"; }; }
src/core/sot.ts#WgslBuiltinName  type  "clip_distances" | "frag_depth" | "front_facing" | "global_invocation_id" | "instance_index" | "local_invocation_id" | "local_invocation_index" | "num_subgroups" | "num_workgroups" | "position" | "primitive_index" | "sample_index" | "sample_mask" | "subgroup_id" | "subgroup_invocation_id" | "subgroup_size" | "vertex_index" | "workgroup_id"
src/core/sot.ts#arrayOf  function  { <H extends StructHandle>(element: H, count: number): HandleArray<H>; <T extends ShaderType>(element: T, count: number): TypeArray<T>; }
src/core/sot.ts#builtin  function  { <N extends FixedTypeBuiltinName>(name: N): FieldSpec<{ readonly vertex_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly instance_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly position: { readonly kind: "vec"; readonly n: 4; readonly elem: "f32"; }; readonly front_facing: { readonly kind: "scalar"; readonly scalar: "bool"; }; readonly frag_depth: { readonly kind: "scalar"; readonly scalar: "f32"; }; readonly sample_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly sample_mask: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly primitive_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly local_invocation_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly local_invocation_index: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly global_invocation_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly workgroup_id: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly num_workgroups: { readonly kind: "vec"; readonly n: 3; readonly elem: "u32"; }; readonly subgroup_invocation_id: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly subgroup_size: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly subgroup_id: { readonly kind: "scalar"; readonly scalar: "u32"; }; readonly num_subgroups: { readonly kind: "scalar"; readonly scalar: "u32"; }; }[N]>; <T extends ShaderType>(name: WgslBuiltinName, type: T): FieldSpec<T>; }
src/core/sot.ts#constDecl  function  <T extends ShaderType>(name: string, type: T, values: { readonly wgsl: number; readonly cpu: number; }) => ConstHandle<T>
src/core/sot.ts#hostBlock  function  <F extends Record<string, UniformFieldSpec>>(typeName: string, at: { group: number; binding: number; as: string; }, fields: F, opts?: { glsl?: "loose" | "std140-block"; precision?: "highp" | "lowp" | "mediump"; }) => UniformStruct<F>
src/core/sot.ts#hostUniform  function  <T extends ShaderType>(name: string, type: T, at: { group: number; binding: number; }, opts?: { precision?: "highp" | "lowp" | "mediump"; }) => Resource<T>
src/core/sot.ts#ioStruct  function  <F extends Record<string, FieldSpec>, N extends string>(name: N, fields: F) => IoStruct<F, N>
src/core/sot.ts#location  const  <T extends ShaderType>(n: number, type: T, interpolate?: string) => FieldSpec<T>
src/core/sot.ts#resource  function  <T extends ShaderType>(name: string, type: T, at: { group: number; binding: number; space?: AddressSpace; }) => Resource<T>
src/core/sot.ts#storageBuffer  function  { <H extends StructHandle>(name: string, element: H, at: { group: number; binding: number; access: "read"; }): StorageBuffer<ReturnType<H["of"]>>; <H extends StructHandle>(name: string, element: H, at: { group: number; binding: number; access: "read_write"; }): StorageBuffer<MutableView<ReturnType<H["of"]>>>; <T extends ShaderType>(name: string, element: T, at: { group: number; binding: number; access: "read"; }): StorageBuffer<ReadonlyNode<KeyOf<T>>>; <T extends ShaderType>(name: string, element: T, at: { group: number; binding: number; access: "read_write"; }): StorageBuffer<Node<KeyOf<T>>>; }
src/core/sot.ts#structDecl  function  <F extends Record<string, ShaderType>, N extends string>(name: N, fields: F) => PlainStruct<F, N>
src/core/sot.ts#uniformStruct  function  <F extends Record<string, UniformFieldSpec>>(typeName: string, at: { group: number; binding: number; as: string; }, fields: F) => UniformStruct<F>
src/core/variant-family.ts#AxisValues  type  { readonly [K in keyof A]: A[K][number]; }
src/core/variant-family.ts#GuardDefines  type  { readonly [K in keyof A]: string | Readonly<Record<string, string>>; }
src/core/variant-family.ts#Variant  interface  { axes: AxisValues<A>; key: string; module: ModuleDecl; reflection: Reflection }
src/core/variant-family.ts#VariantFamily  interface  { emit: { (target: "wgsl", opts?: EmitOptions): ReadonlyMap<string, string>; (target: "glsl-es300", opts?: GlslEmitOptions & { stage?: "fragment" | "vertex"; }): ReadonlyMap<string, string>; }; emitGuarded: (defines: GuardDefines<A>, opts?: GlslEmitOptions & { stage?: "fragment" | "vertex"; }) => string; emitGuardedFragment: (defines: GuardDefines<A>, opts?: GlslEmitOptions & { stage?: "fragment" | "vertex"; }) => EmitFragment; get: (key: string) => Variant<A>; keys: readonly string[]; variants: readonly Variant<A>[] }
src/core/variant-family.ts#VariantFamilySpec  interface  { axes: A; build: (axes: AxisValues<A>) => ModuleDecl; key: (axes: AxisValues<A>) => string }
src/core/variant-family.ts#selectGuardedArm  function  (source: string, defined: Iterable<string>) => string
src/core/variant-family.ts#variantFamily  function  <A extends Record<string, readonly unknown[]>>(spec: VariantFamilySpec<A>) => VariantFamily<A>
src/core/variant-link.ts#GlLinker  interface  { COMPILE_STATUS: number; FRAGMENT_SHADER: number; LINK_STATUS: number; VERTEX_SHADER: number; attachShader: (program: Program, shader: Shader) => void; compileShader: (shader: Shader) => void; createProgram: () => Program; createShader: (type: number) => Shader; deleteProgram: (program: Program) => void; deleteShader: (shader: Shader) => void; getProgramInfoLog: (program: Program) => string; getProgramParameter: (program: Program, pname: number) => unknown; getShaderInfoLog: (shader: Shader) => string; getShaderParameter: (shader: Shader, pname: number) => unknown; linkProgram: (program: Program) => void; shaderSource: (shader: Shader, source: string) => void }
src/core/variant-link.ts#VariantLinkResult  interface  { failedAt?: "emit" | "fragment" | "link" | "vertex"; key: string; log?: string; ok: boolean }
src/core/variant-link.ts#VariantWgslResult  interface  { errors?: readonly string[]; failedAt?: "emit" | "validate"; key: string; ok: boolean }
src/core/variant-link.ts#WgslCompiled  interface  { getCompilationInfo: () => Promise<{ readonly messages: readonly WgslMessage[]; }> }
src/core/variant-link.ts#WgslMessage  interface  { lineNum?: number; message: string; type: string }
src/core/variant-link.ts#WgslValidator  interface  { createShaderModule: (descriptor: { code: string; }) => Module }
src/core/variant-link.ts#linkVariants  function  <A extends Record<string, readonly unknown[]>>(gl: GlLinker<unknown, unknown>, family: VariantFamily<A>, opts?: EmitOptions) => readonly VariantLinkResult[]
src/core/variant-link.ts#validateVariantsWgsl  function  <A extends Record<string, readonly unknown[]>>(device: WgslValidator<unknown>, family: VariantFamily<A>, opts?: EmitOptions) => Promise<readonly VariantWgslResult[]>
src/debug/config.ts#DebugConfigError  class  { cause?: unknown; message: string; name: string; problems: readonly string[]; stack?: string }
src/debug/config.ts#startDebugSessionFromConfig  function  (m: ModuleDecl, config: DebugLaunchConfig, hooks?: { readonly consoleSink?: ConsoleSink; readonly externs?: Readonly<Record<string, number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)>>; }) => DebugSession
src/debug/config/bindings.ts#resolveBindings  function  (m: ModuleDecl, given: Readonly<Record<string, CpuValue>>, structs: ReadonlyMap<string, StructDecl>, problems: string[], entry?: FuncDecl) => Record<string, CpuValue>
src/debug/config/invocation.ts#resolveInvocation  function  (decl: FuncDecl, invocation: DebugInvocation, structs: ReadonlyMap<string, StructDecl>, problems: string[]) => CpuValue[]
src/debug/config/schema.ts#DEBUG_LAUNCH_SCHEMA  const  Readonly<Record<string, unknown>>
src/debug/config/types.ts#DebugInputs  interface  DebugInputs
src/debug/config/types.ts#DebugInvocation  interface  { dispatch?: readonly [number, number, number]; inputs?: DebugInputs }
src/debug/config/types.ts#DebugLaunchConfig  interface  { bindings?: Readonly<Record<string, CpuValue>>; breakpoints?: readonly DebugBreakpoint[]; derivatives?: "quad" | "zero"; entry: string; invocation?: DebugInvocation; maxSteps?: number; name?: string; precision?: CpuPrecision; program?: string; request?: "launch"; stopOnEntry?: boolean; type?: "typeshade" }
src/debug/session.ts#startDebugSession  function  (m: ModuleDecl, entry: string, args?: readonly CpuValue[], opts?: DebugSessionOptions) => DebugSession
src/debug/session/types.ts#DebugBreakpoint  interface  { file?: string; line: number }
src/debug/session/types.ts#DebugPause  interface  { bindingTypes: ReadonlyMap<string, ShaderType>; bindings: ReadonlyMap<string, CpuValue>; frames: readonly DebugStackFrame[]; reason: "breakpoint" | "entry" | "step"; span: SourceSpan; stmt: Stmt }
src/debug/session/types.ts#DebugSession  interface  { continue: () => DebugPause; discarded: boolean; done: boolean; evaluate: (expression: string, frameIndex?: number) => DebugWatchValue; pause: DebugPause; precision: CpuPrecision; result: CpuValue; setBreakpoints: (breakpoints: readonly DebugBreakpoint[]) => void; stepIn: () => DebugPause; stepOut: () => DebugPause; stepOver: () => DebugPause; stubbedIntrinsics: readonly string[]; terminate: () => void }
src/debug/session/types.ts#DebugSessionOptions  interface  { bindings?: Readonly<Record<string, CpuValue>>; breakpoints?: readonly DebugBreakpoint[]; consoleSink?: ConsoleSink; externs?: Readonly<Record<string, number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)>>; gpuStubs?: boolean; maxSteps?: number; precision?: CpuPrecision; stopOnEntry?: boolean }
src/debug/session/types.ts#DebugStackFrame  interface  { callSpan: SourceSpan; fnName: string; fnSpan: SourceSpan; localTypes: ReadonlyMap<string, ShaderType>; locals: ReadonlyMap<string, CpuValue>; span: SourceSpan; stubbedLocals: ReadonlySet<string> }
src/debug/watch.ts#CompiledWatch  interface  { expr: Expr; reads: readonly string[]; type: ShaderType }
src/debug/watch.ts#DebugWatchError  class  { cause?: unknown; message: string; name: string; problems: readonly string[]; stack?: string }
src/debug/watch.ts#DebugWatchValue  interface  { stubbed: boolean; type: ShaderType; value: CpuValue }
src/debug/watch.ts#compileWatch  function  (m: ModuleDecl, scope: ReadonlyMap<string, ShaderType>, expression: string) => CompiledWatch
src/emit-prod.ts#aliasTypes  function  (opts?: { renames?: Map<string, string>; }) => EmitPlugin
src/emit-prod.ts#inline  function  (opts?: { opaque?: InlineOpaque; maxGrowth?: number; report?: InlineDecision[]; }) => EmitPlugin
src/emit-prod.ts#mangle  function  (opts?: { renames?: Map<string, string>; }) => EmitPlugin
src/emit-prod.ts#minify  function  (opts?: MinifyOptions) => EmitPlugin
src/emit-prod.ts#obfuscate  function  (opts?: { renames?: Map<string, string>; }) => EmitPlugin[]
src/emit-prod.ts#prune  function  () => EmitPlugin
src/emit.ts#repack  function  (manifest: Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>, options?: { readonly console?: boolean; }) => Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>
src/fuse.ts#fuse  function  (body: (scope: FuseScope) => void) => Promise<FuseReport>
src/language-service.ts#TypeshadeCompletionItem  interface  { detail: string; insertText?: string; kind: "attribute" | "function" | "keyword" | "type" | "value"; label: string }
src/language-service.ts#TypeshadeDiagnostic  interface  { category: "error" | "message" | "warning"; code?: string; fileName: string; message: string; range: TypeshadeRange; span: TypeshadeTextSpan }
src/language-service.ts#TypeshadeHover  interface  { contents: readonly string[]; range: TypeshadeRange; span: TypeshadeTextSpan }
src/language-service.ts#TypeshadeLanguageService  class  { #service: TypeshadeLanguageService; #withDocument: <T>(source: string, fn: (uri: string) => T) => T; fileName: string; getCompletions: (source: string, position: TypeshadePosition) => readonly TypeshadeCompletionItem[]; getDiagnostics: (source: string) => readonly TypeshadeDiagnostic[]; getHover: (source: string, position: TypeshadePosition) => TypeshadeHover; getOffset: (source: string, position: TypeshadePosition) => number; getPosition: (source: string, offset: number) => TypeshadePosition }
src/language-service.ts#TypeshadeLanguageServiceOptions  interface  { fileName?: string }
src/language-service.ts#TypeshadePosition  interface  { character: number; line: number }
src/language-service.ts#TypeshadeRange  interface  { end: TypeshadePosition; start: TypeshadePosition }
src/language-service.ts#TypeshadeTextSpan  interface  { length: number; start: number }
src/language-service/ambient.ts#AMBIENT_LIB_FILE_TEXT  const  string
src/language-service/ambient.ts#SHADE_DTS  const  string
src/language-service/ambient/attributes.ts#ATTRIBUTE_NAMES  const  readonly string[]
src/language-service/ambient/attributes.ts#WGSL_BUILTIN_NAMES  const  readonly string[]
src/language-service/check.ts#CheckDiagnostic  interface  { code: string; column: number; endColumn: number; endLine: number; file: string; length: number; line: number; message: string; offset: number; severity: "error" | "info" | "warning"; source: "typescript" | "typeshade" }
src/language-service/check.ts#CheckDocument  interface  { path: string; text: string; uri: string }
src/language-service/check.ts#CheckOptions  interface  { deprecations?: boolean; readDocument?: (uri: string) => string }
src/language-service/check.ts#CheckReport  interface  { diagnostics: readonly CheckDiagnostic[]; errors: number; files: readonly string[]; warnings: number }
src/language-service/check.ts#checkDocuments  function  (docs: readonly CheckDocument[], options?: CheckOptions) => CheckReport
src/language-service/check.ts#checkOpenDocument  function  (service: TypeshadeLanguageService, doc: CheckDocument, options?: Pick<CheckOptions, "deprecations">) => CheckDiagnostic[]
src/language-service/docs.ts#ATTRIBUTE_DOCS  const  Readonly<Record<string, string>>
src/language-service/docs.ts#BUILTIN_DOCS  const  Readonly<Record<string, string>>
src/language-service/docs.ts#CONSTANT_DOCS  const  Readonly<Record<string, string>>
src/language-service/docs.ts#MATH_MEMBER_DOCS  const  Readonly<Record<string, string>>
src/language-service/docs/function-docs.ts#FUNCTION_DOCS  const  Readonly<Record<string, string>>
src/language-service/docs/type-docs.ts#TYPE_DOCS  const  Readonly<Record<string, string>>
src/language-service/document-sync.ts#DocumentSync  class  { hasDirective: (fileName: string, text: string) => boolean; host: SyncHost; nextVersion: number; open: Map<string, string>; openFileNames: () => readonly string[]; projectVersion: string; pruneIfProjectChanged: () => void; readDocument: (uri: string) => string; refreshOthers: (except: string) => void; send: (fileName: string) => boolean; served: Set<string>; shade: TypeshadeLanguageService; sync: (fileName: string, isTypeshade: boolean) => boolean; textOf: (fileName: string) => string }
src/language-service/document-sync.ts#SyncHost  interface  { getProjectVersion?: () => string; getScriptFileNames: () => string[]; getScriptSnapshot: (fileName: string) => { getText(start: number, end: number): string; getLength(): number; }; getScriptVersion: (fileName: string) => string; readFile?: (fileName: string) => string }
src/language-service/positions.ts#offsetAt  function  (text: string, position: TypeshadePosition) => number
src/language-service/positions.ts#positionAt  function  (text: string, offset: number) => TypeshadePosition
src/language-service/positions.ts#rangeForSpan  function  (text: string, span: TypeshadeTextSpan) => TypeshadeRange
src/language-service/positions.ts#spanForRange  function  (text: string, range: TypeshadeRange) => TypeshadeTextSpan
src/language-service/service.ts#createTypeshadeLanguageService  function  (host?: TypeshadeLanguageServiceHost) => TypeshadeLanguageService
src/language-service/service/types.ts#TypeshadeLanguageService  interface  { closeDocument: (uri: string) => void; getCompiledOutput: (uri: string, target: "glsl-fragment" | "glsl-vertex" | "wgsl") => TypeshadeCompiledOutput; getCompletions: (uri: string, position: TypeshadePosition) => readonly TypeshadeCompletionItem[]; getDefinition: (uri: string, position: TypeshadePosition) => readonly TypeshadeLocation[]; getDiagnostics: (uri: string) => readonly TypeshadeDiagnostic[]; getDocumentSymbols: (uri: string) => readonly TypeshadeDocumentSymbol[]; getHover: (uri: string, position: TypeshadePosition) => TypeshadeHover; getReferences: (uri: string, position: TypeshadePosition, options?: { includeDeclaration?: boolean; }) => readonly TypeshadeLocation[]; getSemanticTokens: (uri: string, range?: TypeshadeRange) => readonly TypeshadeSemanticToken[]; getSignatureHelp: (uri: string, position: TypeshadePosition) => TypeshadeSignatureHelp; offsetAt: (uri: string, position: TypeshadePosition) => number; openDocument: (uri: string, text: string, version?: number) => void; positionAt: (uri: string, offset: number) => TypeshadePosition; prepareRename: (uri: string, position: TypeshadePosition) => { range: TypeshadeRange; placeholder: string; }; rename: (uri: string, position: TypeshadePosition, newName: string) => Readonly<Record<string, readonly TypeshadeTextEdit[]>>; updateDocument: (uri: string, text: string, version?: number) => void }
src/language-service/service/types.ts#TypeshadeLanguageServiceHost  interface  { ambientLib?: string; ambientLibUri?: string; readDocument?: (uri: string) => string; resolveImport?: (fromUri: string, specifier: string) => string }
src/language-service/session/program-paths.ts#AMBIENT_LIB_URI  const  "typeshade:shade.d.ts"
src/language-service/types.ts#TypeshadeCompiledOutput  interface  { diagnostics: readonly TypeshadeDiagnostic[]; target: "glsl-fragment" | "glsl-vertex" | "wgsl"; text: string }
src/language-service/types.ts#TypeshadeCompletionItem  interface  { detail?: string; documentation?: string; filterText?: string; insertText?: string; insertTextFormat?: "plain" | "snippet"; kind: TypeshadeCompletionKind; label: string; sortText?: string; textEdit?: TypeshadeTextEdit }
src/language-service/types.ts#TypeshadeCompletionKind  type  "attribute" | "builtin" | "field" | "function" | "keyword" | "resource" | "snippet" | "struct" | "type" | "variable"
src/language-service/types.ts#TypeshadeDiagnostic  interface  { code: number | string; message: string; range: TypeshadeRange; relatedInformation?: readonly { location: TypeshadeLocation; message: string; }[]; severity: TypeshadeSeverity; source: "typescript" | "typeshade"; span: TypeshadeTextSpan; uri: string }
src/language-service/types.ts#TypeshadeDocumentSymbol  interface  { children?: readonly TypeshadeDocumentSymbol[]; detail?: string; kind: TypeshadeSymbolKind; name: string; range: TypeshadeRange; selectionRange: TypeshadeRange }
src/language-service/types.ts#TypeshadeHover  interface  { contents: string; range: TypeshadeRange }
src/language-service/types.ts#TypeshadeLocation  interface  { range: TypeshadeRange; uri: string }
src/language-service/types.ts#TypeshadePosition  interface  { character: number; line: number }
src/language-service/types.ts#TypeshadeRange  interface  { end: TypeshadePosition; start: TypeshadePosition }
src/language-service/types.ts#TypeshadeSemanticToken  interface  { character: number; length: number; line: number; modifiers: readonly TypeshadeSemanticTokenModifier[]; type: TypeshadeSemanticTokenType }
src/language-service/types.ts#TypeshadeSemanticTokenModifier  type  "declaration" | "defaultLibrary" | "entry" | "gpu" | "readonly"
src/language-service/types.ts#TypeshadeSemanticTokenType  type  "builtin" | "decorator" | "function" | "keyword" | "number" | "operator" | "parameter" | "property" | "resource" | "string" | "struct" | "type" | "variable"
src/language-service/types.ts#TypeshadeSeverity  type  "error" | "hint" | "information" | "warning"
src/language-service/types.ts#TypeshadeSignatureHelp  interface  { activeParameter: number; activeSignature: number; signatures: readonly { readonly label: string; readonly documentation?: string; readonly parameters: readonly { label: string; documentation?: string; }[]; }[] }
src/language-service/types.ts#TypeshadeSymbolKind  type  "constant" | "entry" | "field" | "function" | "parameter" | "resource" | "struct" | "variable"
src/language-service/types.ts#TypeshadeTextEdit  interface  { newText: string; range: TypeshadeRange }
src/language-service/types.ts#TypeshadeTextSpan  interface  { length: number; start: number }
src/random/generator.ts#generator  function  (seed: number) => () => number
src/random/index.ts#fillUniform  const  { (out: Float32Array, seed: u32): Promise<void>; (out: Buffer<f32>, seed: Buffer<u32> | u32): void; (out: Buffer<f32> | Float32Array, seed: Buffer<u32> | u32): Promise<void>; }
src/random/index.ts#fillWords  const  { (out: Uint32Array, seed: u32): Promise<void>; (out: Buffer<u32>, seed: Buffer<u32> | u32): void; (out: Buffer<u32> | Uint32Array, seed: Buffer<u32> | u32): Promise<void>; }
src/random/index.ts#hash32  const  (x: u32) => u32
src/random/index.ts#uniform  const  (word: u32) => f32
src/random/index.ts#xorshift32  const  (state: u32) => u32
src/runtime/chunk.ts#ChunkRate  interface  { chunks: number; lastUnits: number; longestMs: number; msPerUnit: number }
src/runtime/device.ts#createDevice  function  (options?: DeviceOptions) => Promise<Device>
src/runtime/device/types.ts#Device  interface  { array: { <T extends ScalarArray>(value: T): Buffer<ElementOfTyped<T>>; (value: readonly number[]): Buffer<number>; <E extends ZeroedElement>(length: number, element: E): Buffer<ZeroedBufferElement<E>>; }; chunkRates: Readonly<Record<string, ChunkRate>>; chunkSize: (key: string, max: number, min?: number) => number; dispose: () => Promise<void>; fp64Flavor: Fp64Flavor; frame: () => Frame; fuse: (body: (scope: FuseScope) => void, options?: { readonly chunk?: { readonly key: string; readonly units: number; }; }) => Promise<FuseReport>; info: DeviceInfo; limits: Readonly<Record<string, number>>; load: <E extends PackBindings>(program: Pack<E>, options?: LoadOptions) => Program<E>; lost: Promise<{ readonly reason: string; readonly message: string; }>; native: object; release: (array: AnyBuffer) => void; sampler: (options?: SamplerSource) => Sampler; skipped: readonly { readonly tier: "cpu" | "webgl2" | "webgpu"; readonly reason: string; }[]; statistics: DeviceStatistics; submit: (...encoders: readonly object[]) => Promise<{ readonly console: readonly { readonly entry: string; readonly lines: number; readonly dropped: number; }[]; }>; texture: (options: object | TextureOptions) => Texture; textureCompression: readonly ("astc" | "bc" | "etc2")[]; tier: "cpu" | "webgl2" | "webgpu"; timeBudgetMs: number; use: () => DeviceUse; wait: () => Promise<void> }
src/runtime/device/types.ts#DeviceOptions  type  { readonly limits?: Readonly<Record<string, number>>; readonly features?: readonly string[]; readonly poolBytes?: number; readonly fp64Flavor?: "auto" | Fp64Flavor; readonly subgroups?: "auto" | "off"; readonly timeBudgetMs?: number; readonly programs?: readonly Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>[]; readonly console?: "print" | ConsoleSink; readonly consoleBytes?: number; readonly emit?: (manifest: Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>, options: { readonly console?: boolean; }) => Pack<Readonly<Record<string, Readonly<Record<string, unknown>>>>>; } & ({ readonly prefer?: readonly ("cpu" | "webgl2" | "webgpu")[]; readonly device?: undefined; } | { readonly device: object; readonly prefer?: undefined; })
src/runtime/device/types.ts#DeviceStatistics  interface  { allocations: number; live: number; liveBytes: number; pooledBytes: number; readBytes: number; reuses: number; uploadBytes: number; variants: Readonly<Record<string, "subgroup" | "tree">> }
src/runtime/free-array.ts#array  type  number extends N ? Unsized<T> : readonly T[]
src/runtime/geometry.ts#Geometry  type  { readonly count: number; readonly instances?: number; readonly vertices?: object | ArrayBufferView | Buffer<f32> | Buffer<i32> | Buffer<u32>; readonly indices?: Buffer<u32> | Uint16Array | Uint32Array | { readonly buffer: object; readonly format: "uint16" | "uint32"; }; readonly firstVertex?: number; readonly firstIndex?: number; readonly baseVertex?: number; readonly firstInstance?: number; readonly indirect?: never; readonly offset?: never; } | { readonly indirect: Buffer<u32>; readonly offset?: number; readonly vertices?: object | ArrayBufferView | Buffer<f32> | Buffer<i32> | Buffer<u32>; readonly indices?: Buffer<u32> | Uint16Array | Uint32Array | { readonly buffer: object; readonly format: "uint16" | "uint32"; }; readonly count?: never; readonly instances?: never; readonly firstVertex?: never; readonly firstIndex?: never; readonly baseVertex?: never; readonly firstInstance?: never; }
src/runtime/host-types.ts#bool  type  boolean & { readonly [tag]?: "bool"; }
src/runtime/host-types.ts#f32  type  number & { readonly [tag]?: "f32"; }
src/runtime/host-types.ts#f64  type  number & { readonly [tag]?: "f64"; }
src/runtime/host-types.ts#i32  type  number & { readonly [tag]?: "i32"; }
src/runtime/host-types.ts#mat2  type  readonly [T, T, T, T] & { readonly [tag]?: "mat2x2"; }
src/runtime/host-types.ts#mat2x2  type  readonly [T, T, T, T] & { readonly [tag]?: "mat2x2"; }
src/runtime/host-types.ts#mat2x2f  type  readonly [f32, f32, f32, f32] & { readonly [tag]?: "mat2x2"; }
src/runtime/host-types.ts#mat2x3  type  readonly [f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat2x3"; }
src/runtime/host-types.ts#mat2x3f  type  readonly [f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat2x3"; }
src/runtime/host-types.ts#mat2x4  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat2x4"; }
src/runtime/host-types.ts#mat2x4f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat2x4"; }
src/runtime/host-types.ts#mat3  type  readonly [T, T, T, T, T, T, T, T, T] & { readonly [tag]?: "mat3x3"; }
src/runtime/host-types.ts#mat3x2  type  readonly [f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat3x2"; }
src/runtime/host-types.ts#mat3x2f  type  readonly [f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat3x2"; }
src/runtime/host-types.ts#mat3x3  type  readonly [T, T, T, T, T, T, T, T, T] & { readonly [tag]?: "mat3x3"; }
src/runtime/host-types.ts#mat3x3f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat3x3"; }
src/runtime/host-types.ts#mat3x4  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat3x4"; }
src/runtime/host-types.ts#mat3x4f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat3x4"; }
src/runtime/host-types.ts#mat4  type  readonly [T, T, T, T, T, T, T, T, T, T, T, T, T, T, T, T] & { readonly [tag]?: "mat4x4"; }
src/runtime/host-types.ts#mat4x2  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat4x2"; }
src/runtime/host-types.ts#mat4x2f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat4x2"; }
src/runtime/host-types.ts#mat4x3  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat4x3"; }
src/runtime/host-types.ts#mat4x3f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat4x3"; }
src/runtime/host-types.ts#mat4x4  type  readonly [T, T, T, T, T, T, T, T, T, T, T, T, T, T, T, T] & { readonly [tag]?: "mat4x4"; }
src/runtime/host-types.ts#mat4x4f  type  readonly [f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32, f32] & { readonly [tag]?: "mat4x4"; }
src/runtime/host-types.ts#u32  type  number & { readonly [tag]?: "u32"; }
src/runtime/host-types.ts#vec2  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec2b  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<bool>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => bool; concat: { (...items: ConcatArray<bool>[]): bool[]; (...items: (ConcatArray<bool> | bool)[]): bool[]; }; entries: () => ArrayIterator<[number, bool]>; every: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): bool[]; }; find: { <S extends bool>(predicate: (value: bool, index: number, obj: readonly bool[]) => value is S, thisArg?: any): S; (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any): bool; }; findIndex: (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: bool, index: number, array: bool[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: bool, index: number, array: readonly bool[]) => void, thisArg?: any) => void; includes: (searchElement: bool, fromIndex?: number) => boolean; indexOf: (searchElement: bool, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: bool, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: bool, index: number, array: readonly bool[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => bool[]; some: (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<bool> }
src/runtime/host-types.ts#vec2d  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec2f  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec2f64  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec2i  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<i32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => i32; concat: { (...items: ConcatArray<i32>[]): i32[]; (...items: (ConcatArray<i32> | i32)[]): i32[]; }; entries: () => ArrayIterator<[number, i32]>; every: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): i32[]; }; find: { <S extends i32>(predicate: (value: i32, index: number, obj: readonly i32[]) => value is S, thisArg?: any): S; (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any): i32; }; findIndex: (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: i32, index: number, array: i32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: i32, index: number, array: readonly i32[]) => void, thisArg?: any) => void; includes: (searchElement: i32, fromIndex?: number) => boolean; indexOf: (searchElement: i32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: i32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: i32, index: number, array: readonly i32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => i32[]; some: (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<i32> }
src/runtime/host-types.ts#vec2u  type  { 0: <no-declaration>; 1: <no-declaration>; [iterator]: () => ArrayIterator<u32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => u32; concat: { (...items: ConcatArray<u32>[]): u32[]; (...items: (ConcatArray<u32> | u32)[]): u32[]; }; entries: () => ArrayIterator<[number, u32]>; every: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): u32[]; }; find: { <S extends u32>(predicate: (value: u32, index: number, obj: readonly u32[]) => value is S, thisArg?: any): S; (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any): u32; }; findIndex: (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: u32, index: number, array: u32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: u32, index: number, array: readonly u32[]) => void, thisArg?: any) => void; includes: (searchElement: u32, fromIndex?: number) => boolean; indexOf: (searchElement: u32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: u32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: u32, index: number, array: readonly u32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => u32[]; some: (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<u32> }
src/runtime/host-types.ts#vec3  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec3b  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<bool>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => bool; concat: { (...items: ConcatArray<bool>[]): bool[]; (...items: (ConcatArray<bool> | bool)[]): bool[]; }; entries: () => ArrayIterator<[number, bool]>; every: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): bool[]; }; find: { <S extends bool>(predicate: (value: bool, index: number, obj: readonly bool[]) => value is S, thisArg?: any): S; (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any): bool; }; findIndex: (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: bool, index: number, array: bool[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: bool, index: number, array: readonly bool[]) => void, thisArg?: any) => void; includes: (searchElement: bool, fromIndex?: number) => boolean; indexOf: (searchElement: bool, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: bool, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: bool, index: number, array: readonly bool[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => bool[]; some: (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<bool> }
src/runtime/host-types.ts#vec3d  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec3f  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec3f64  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec3i  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<i32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => i32; concat: { (...items: ConcatArray<i32>[]): i32[]; (...items: (ConcatArray<i32> | i32)[]): i32[]; }; entries: () => ArrayIterator<[number, i32]>; every: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): i32[]; }; find: { <S extends i32>(predicate: (value: i32, index: number, obj: readonly i32[]) => value is S, thisArg?: any): S; (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any): i32; }; findIndex: (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: i32, index: number, array: i32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: i32, index: number, array: readonly i32[]) => void, thisArg?: any) => void; includes: (searchElement: i32, fromIndex?: number) => boolean; indexOf: (searchElement: i32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: i32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: i32, index: number, array: readonly i32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => i32[]; some: (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<i32> }
src/runtime/host-types.ts#vec3u  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; [iterator]: () => ArrayIterator<u32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => u32; concat: { (...items: ConcatArray<u32>[]): u32[]; (...items: (ConcatArray<u32> | u32)[]): u32[]; }; entries: () => ArrayIterator<[number, u32]>; every: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): u32[]; }; find: { <S extends u32>(predicate: (value: u32, index: number, obj: readonly u32[]) => value is S, thisArg?: any): S; (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any): u32; }; findIndex: (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: u32, index: number, array: u32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: u32, index: number, array: readonly u32[]) => void, thisArg?: any) => void; includes: (searchElement: u32, fromIndex?: number) => boolean; indexOf: (searchElement: u32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: u32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: u32, index: number, array: readonly u32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => u32[]; some: (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<u32> }
src/runtime/host-types.ts#vec4  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec4b  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<bool>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => bool; concat: { (...items: ConcatArray<bool>[]): bool[]; (...items: (ConcatArray<bool> | bool)[]): bool[]; }; entries: () => ArrayIterator<[number, bool]>; every: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends bool>(predicate: (value: bool, index: number, array: readonly bool[]) => value is S, thisArg?: any): S[]; (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any): bool[]; }; find: { <S extends bool>(predicate: (value: bool, index: number, obj: readonly bool[]) => value is S, thisArg?: any): S; (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any): bool; }; findIndex: (predicate: (value: bool, index: number, obj: readonly bool[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: bool, index: number, array: bool[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: bool, index: number, array: readonly bool[]) => void, thisArg?: any) => void; includes: (searchElement: bool, fromIndex?: number) => boolean; indexOf: (searchElement: bool, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: bool, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: bool, index: number, array: readonly bool[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool): bool; (callbackfn: (previousValue: bool, currentValue: bool, currentIndex: number, array: readonly bool[]) => bool, initialValue: bool): bool; <U>(callbackfn: (previousValue: U, currentValue: bool, currentIndex: number, array: readonly bool[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => bool[]; some: (predicate: (value: bool, index: number, array: readonly bool[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<bool> }
src/runtime/host-types.ts#vec4d  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec4f  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<f32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f32; concat: { (...items: ConcatArray<f32>[]): f32[]; (...items: (ConcatArray<f32> | f32)[]): f32[]; }; entries: () => ArrayIterator<[number, f32]>; every: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f32>(predicate: (value: f32, index: number, array: readonly f32[]) => value is S, thisArg?: any): S[]; (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any): f32[]; }; find: { <S extends f32>(predicate: (value: f32, index: number, obj: readonly f32[]) => value is S, thisArg?: any): S; (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any): f32; }; findIndex: (predicate: (value: f32, index: number, obj: readonly f32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f32, index: number, array: f32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f32, index: number, array: readonly f32[]) => void, thisArg?: any) => void; includes: (searchElement: f32, fromIndex?: number) => boolean; indexOf: (searchElement: f32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f32, index: number, array: readonly f32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32): f32; (callbackfn: (previousValue: f32, currentValue: f32, currentIndex: number, array: readonly f32[]) => f32, initialValue: f32): f32; <U>(callbackfn: (previousValue: U, currentValue: f32, currentIndex: number, array: readonly f32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f32[]; some: (predicate: (value: f32, index: number, array: readonly f32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f32> }
src/runtime/host-types.ts#vec4f64  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<f64>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => f64; concat: { (...items: ConcatArray<f64>[]): f64[]; (...items: (ConcatArray<f64> | f64)[]): f64[]; }; entries: () => ArrayIterator<[number, f64]>; every: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends f64>(predicate: (value: f64, index: number, array: readonly f64[]) => value is S, thisArg?: any): S[]; (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any): f64[]; }; find: { <S extends f64>(predicate: (value: f64, index: number, obj: readonly f64[]) => value is S, thisArg?: any): S; (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any): f64; }; findIndex: (predicate: (value: f64, index: number, obj: readonly f64[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: f64, index: number, array: f64[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: f64, index: number, array: readonly f64[]) => void, thisArg?: any) => void; includes: (searchElement: f64, fromIndex?: number) => boolean; indexOf: (searchElement: f64, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: f64, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: f64, index: number, array: readonly f64[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64): f64; (callbackfn: (previousValue: f64, currentValue: f64, currentIndex: number, array: readonly f64[]) => f64, initialValue: f64): f64; <U>(callbackfn: (previousValue: U, currentValue: f64, currentIndex: number, array: readonly f64[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => f64[]; some: (predicate: (value: f64, index: number, array: readonly f64[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<f64> }
src/runtime/host-types.ts#vec4i  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<i32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => i32; concat: { (...items: ConcatArray<i32>[]): i32[]; (...items: (ConcatArray<i32> | i32)[]): i32[]; }; entries: () => ArrayIterator<[number, i32]>; every: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends i32>(predicate: (value: i32, index: number, array: readonly i32[]) => value is S, thisArg?: any): S[]; (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any): i32[]; }; find: { <S extends i32>(predicate: (value: i32, index: number, obj: readonly i32[]) => value is S, thisArg?: any): S; (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any): i32; }; findIndex: (predicate: (value: i32, index: number, obj: readonly i32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: i32, index: number, array: i32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: i32, index: number, array: readonly i32[]) => void, thisArg?: any) => void; includes: (searchElement: i32, fromIndex?: number) => boolean; indexOf: (searchElement: i32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: i32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: i32, index: number, array: readonly i32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32): i32; (callbackfn: (previousValue: i32, currentValue: i32, currentIndex: number, array: readonly i32[]) => i32, initialValue: i32): i32; <U>(callbackfn: (previousValue: U, currentValue: i32, currentIndex: number, array: readonly i32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => i32[]; some: (predicate: (value: i32, index: number, array: readonly i32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<i32> }
src/runtime/host-types.ts#vec4u  type  { 0: <no-declaration>; 1: <no-declaration>; 2: <no-declaration>; 3: <no-declaration>; [iterator]: () => ArrayIterator<u32>; [unscopables]: { readonly [x: number]: boolean; readonly length?: boolean; toString?: boolean; toLocaleString?: boolean; concat?: boolean; join?: boolean; slice?: boolean; indexOf?: boolean; lastIndexOf?: boolean; every?: boolean; some?: boolean; forEach?: boolean; map?: boolean; filter?: boolean; reduce?: boolean; reduceRight?: boolean; find?: boolean; findIndex?: boolean; [Symbol.iterator]?: boolean; entries?: boolean; keys?: boolean; values?: boolean; readonly [Symbol.unscopables]?: boolean; includes?: boolean; flatMap?: boolean; flat?: boolean; at?: boolean; }; at: (index: number) => u32; concat: { (...items: ConcatArray<u32>[]): u32[]; (...items: (ConcatArray<u32> | u32)[]): u32[]; }; entries: () => ArrayIterator<[number, u32]>; every: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): this is readonly S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): boolean; }; filter: { <S extends u32>(predicate: (value: u32, index: number, array: readonly u32[]) => value is S, thisArg?: any): S[]; (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any): u32[]; }; find: { <S extends u32>(predicate: (value: u32, index: number, obj: readonly u32[]) => value is S, thisArg?: any): S; (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any): u32; }; findIndex: (predicate: (value: u32, index: number, obj: readonly u32[]) => unknown, thisArg?: any) => number; flat: <A, D extends number = 1>(this: A, depth?: D) => FlatArray<A, D>[]; flatMap: <U, This = undefined>(callback: (this: This, value: u32, index: number, array: u32[]) => U | readonly U[], thisArg?: This) => U[]; forEach: (callbackfn: (value: u32, index: number, array: readonly u32[]) => void, thisArg?: any) => void; includes: (searchElement: u32, fromIndex?: number) => boolean; indexOf: (searchElement: u32, fromIndex?: number) => number; join: (separator?: string) => string; keys: () => ArrayIterator<number>; lastIndexOf: (searchElement: u32, fromIndex?: number) => number; length: <no-declaration>; map: <U>(callbackfn: (value: u32, index: number, array: readonly u32[]) => U, thisArg?: any) => U[]; reduce: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; reduceRight: { (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32): u32; (callbackfn: (previousValue: u32, currentValue: u32, currentIndex: number, array: readonly u32[]) => u32, initialValue: u32): u32; <U>(callbackfn: (previousValue: U, currentValue: u32, currentIndex: number, array: readonly u32[]) => U, initialValue: U): U; }; slice: (start?: number, end?: number) => u32[]; some: (predicate: (value: u32, index: number, array: readonly u32[]) => unknown, thisArg?: any) => boolean; toLocaleString: { (): string; (locales: string | string[], options?: NumberFormatOptions & DateTimeFormatOptions): string; }; toString: () => string; values: () => ArrayIterator<u32> }
src/runtime/program.ts#Bindings  type  { readonly [x: string]: unknown; }
src/runtime/program.ts#BindingsOf  type  P extends Pack<infer E extends Readonly<Record<string, Readonly<Record<string, unknown>>>>> ? K extends keyof E ? E[K] : never : never
src/runtime/program.ts#CompareFunction  type  "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"
src/runtime/program.ts#ComputePipeline  interface  { dispatch: (target: object, bindings: B, workgroups: number | readonly number[], host?: { readonly encoder: object; }) => void; entry: string; workgroupShape: readonly [number, number, number] }
src/runtime/program.ts#Program  interface  { compute: <K extends keyof E & string = keyof E & string>(entry?: K, options?: { readonly constants?: Readonly<Record<string, number | boolean>>; }) => Promise<ComputePipeline<E[K]>>; manifest: Pack<E>; recording: boolean; render: <const S extends RenderState & EntryNames<E> = Record<never, never>>(state?: S) => Promise<RenderPipeline<RenderBindings<E, S>>> }
src/runtime/program.ts#RenderPipeline  interface  { draw: (pass: object, bindings: B, geometry: Geometry, host?: { readonly encoder: object; }) => void; fragment: string; vertex: string }
src/runtime/program.ts#RenderState  interface  { blendConstant?: ArrayLike<number>; constants?: Readonly<Record<string, number | boolean>>; depth?: { readonly format: string; readonly compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; readonly write?: boolean; readonly bias?: { readonly constant?: number; readonly slopeScale?: number; readonly clamp?: number; }; readonly stencil?: StencilState; }; fragment?: string; multisample?: { readonly count?: number; readonly mask?: number; }; primitive?: { readonly topology?: string; readonly cullMode?: "back" | "front" | "none"; readonly frontFace?: "ccw" | "cw"; }; targets?: readonly TargetState[]; vertex?: string }
src/runtime/program.ts#StencilFaceState  interface  { compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; depthFailOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"; failOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"; passOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero" }
src/runtime/program.ts#StencilOperation  type  "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"
src/runtime/program.ts#StencilState  interface  { back?: StencilFaceState; compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; depthFailOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"; failOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"; front?: StencilFaceState; passOp?: "decrement-clamp" | "decrement-wrap" | "increment-clamp" | "increment-wrap" | "invert" | "keep" | "replace" | "zero"; readMask?: number; reference?: number; writeMask?: number }
src/runtime/resource.ts#Buffer  interface  { [dispose]: () => void; at: (index: number) => BufferElement<T>; dispose: () => void; length: number; needsUpdate: boolean; read: () => Promise<BufferRead<T>>; resize: (length: number) => void; set: (data: BufferData<T>) => void }
src/runtime/resource.ts#Uniform  type  { readonly [K in DataKeys<T>]: FieldOf<T[K]>; } & { set(value: Some<T>): void; } & Disposable & { needsUpdate: boolean; dispose(): void; }
src/runtime/resource.ts#texture  function  (options: { readonly size: readonly [number, number]; readonly format: string; readonly storage?: boolean; }) => Texture
src/runtime/resource.ts#uniform  function  <T extends object>(cls: ResourceClass<T, "dispose" | "needsUpdate" | "set">, init?: Some<T>) => Uniform<T>
src/runtime/resource.ts#zeros  function  <T extends object>(cls: ResourceClass<T, "set">, length: number) => Buffer<T>
src/runtime/resources.ts#Sampler  interface  { sampler: object }
src/runtime/resources.ts#SamplerOptions  interface  { address?: "clamp" | "mirror" | "repeat"; compare?: "always" | "equal" | "greater" | "greater-equal" | "less" | "less-equal" | "never" | "not-equal"; filter?: "linear" | "nearest"; lodMaxClamp?: number; lodMinClamp?: number; mipmapFilter?: "linear" | "nearest" }
src/runtime/resources.ts#Texture  interface  { destroy: () => void; format: string; generateMipmaps: () => void; height: number; mipLevelCount: number; read: (options?: { readonly layer?: number; readonly mipLevel?: number; }) => Promise<Uint8Array>; readFloats: (options?: { readonly layer?: number; readonly mipLevel?: number; }) => Promise<Float32Array>; resize: (width: number, height: number) => void; texture: object; view: (options?: { readonly baseMipLevel?: number; readonly mipLevelCount?: number; }) => TextureView; width: number; write: (data: ArrayBufferView, options?: { readonly layer?: number; readonly mipLevel?: number; readonly origin?: readonly [number, number]; readonly size?: readonly [number, number]; }) => void }
src/runtime/resources.ts#TextureOptions  interface  { dimension?: "2d" | "3d"; format: string; mipLevelCount?: number; sampleCount?: number; size: readonly [number, number, number] | readonly [number, number]; storage?: boolean }
src/runtime/resources.ts#TextureView  interface  { baseMipLevel: number; mipLevelCount: number; texture: Texture }
src/runtime/runtime.ts#DepthAttachment  type  { readonly target: Texture | TextureView; } & (DepthAspect & { readonly stencil?: StencilAspect; })
src/runtime/runtime.ts#Frame  interface  { dispatch: <B>(pipeline: ComputePipeline<B>, bindings: NoInfer<B>, workgroups: number | readonly number[]) => void; encoder: object; generateMipmaps: (texture: Texture) => void; pass: (targets: PassTargets, record: (pass: RenderPass) => void) => void; submit: () => Promise<{ readonly console: readonly { readonly entry: string; readonly lines: number; readonly dropped: number; }[]; }> }
src/runtime/runtime.ts#LoadOptions  interface  { console?: boolean }
src/runtime/runtime.ts#PassTargets  interface  { color?: readonly (Texture | { readonly target: object | Texture | TextureView; readonly clear?: readonly [number, number, number, number]; readonly load?: "clear" | "load"; readonly store?: "discard" | "store"; } | (object & { readonly target?: never; }))[]; depth?: DepthAttachment | Texture | TextureView }
src/runtime/runtime.ts#RenderPass  interface  { draw: <B>(pipeline: RenderPipeline<B>, bindings: NoInfer<B>, geometry: Geometry) => void; raw: object; setBlendConstant: (color: ArrayLike<number>) => void; setScissorRect: (x: number, y: number, width: number, height: number) => void; setStencilReference: (reference: number) => void; setViewport: (x: number, y: number, width: number, height: number, minDepth?: number, maxDepth?: number) => void }
src/vite.ts#TypeshadeViteOptions  interface  { console?: "always" | "dev" | "never"; fuse?: boolean; ir?: boolean; originNamespace?: string; tiers?: TypeshadeTiers }
src/vite.ts#TypeshadeVitePlugin  interface  { buildStart: () => void; config: () => { optimizeDeps: { include: string[]; exclude: string[]; }; }; configResolved: (config: { readonly command: string; readonly root?: string; }) => void; enforce: "pre"; generateBundle: (options: unknown, bundle: Record<string, BundleEntry>) => void; load: (id: string) => Promise<string>; name: "typeshade"; resolveId: (source: string, importer: string) => string; transform: (code: string, id: string) => Promise<{ code: string; map: null; }> }
src/vite.ts#typeshade  function  (options?: TypeshadeViteOptions) => TypeshadeVitePlugin
src/wasm.ts#initCompiler  function  (wasm?: string | Module | Response | URL) => Promise<void>
```
