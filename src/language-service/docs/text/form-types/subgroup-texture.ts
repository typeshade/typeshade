import type { Domain, ParamsAndResult } from './facts.js';

export type ElementKind = Extract<Domain, 'fiu32_f16' | 'iu32'>;

export type ReductionName =
  | 'subgroupAdd'
  | 'subgroupMul'
  | 'subgroupMin'
  | 'subgroupMax'
  | 'subgroupAnd'
  | 'subgroupOr'
  | 'subgroupXor';

export type ScanName =
  'subgroupExclusiveAdd' | 'subgroupInclusiveAdd' | 'subgroupExclusiveMul' | 'subgroupInclusiveMul';

export type ShuffleName =
  'subgroupShuffle' | 'subgroupShuffleDown' | 'subgroupShuffleUp' | 'subgroupShuffleXor';

export interface SubgroupTexts {
  vectorType(kind: ElementKind): string;
  scalarType(kind: ElementKind): string;
  contribution(value: string): string;
  reductionResult(result: string, vector: boolean): string;
  scanResult(result: string, first: string, vector: boolean): string;
  moveResult(result: string): string;
  readonly offeredValue: string;
  readonly reductions: Readonly<Record<ReductionName, { value: string; result: string }>>;
  readonly scans: Readonly<Record<ScanName, { value: string; result: string; first: string }>>;
  readonly broadcast: { readonly index: string; readonly result: string };
  readonly broadcastFirst: { readonly result: string };
  readonly shuffles: Readonly<Record<ShuffleName, { index: string; result: string }>>;
  readonly all: ParamsAndResult;
  readonly any: ParamsAndResult;
  readonly ballot: ParamsAndResult;
  readonly elect: ParamsAndResult;
}

export type TextureTextName =
  | 'sampledElement'
  | 'texelFormat'
  | 'loadAccess'
  | 'storeAccess'
  | 'anyAccess'
  | 'sampled2d'
  | 'sampled2dArray'
  | 'sampledCube'
  | 'sampledCubeArray'
  | 'sampled3d'
  | 'sampled1d'
  | 'depth2d'
  | 'depth2dArray'
  | 'depthCube'
  | 'depthCubeArray'
  | 'sampler'
  | 'comparisonSampler'
  | 'coords2d'
  | 'coords3d'
  | 'coordsCube'
  | 'coords1d'
  | 'layer'
  | 'depthReference'
  | 'sampleLevel'
  | 'texel2d'
  | 'texel3d'
  | 'texel1d'
  | 'loadLevel'
  | 'sampleIndex'
  | 'dimensionsLevel'
  | 'filteredColor'
  | 'bias'
  | 'comparedImplicit'
  | 'comparedLevelZero'
  | 'gatheredComparisons'
  | 'gatheredDepths'
  | 'channel'
  | 'channelResult'
  | 'gather2d'
  | 'gather2dArray'
  | 'gatherCube'
  | 'gatherCubeArray'
  | 'loadedTexel'
  | 'storageTexel'
  | 'load2d'
  | 'load2dArray'
  | 'load3d'
  | 'load1d'
  | 'loadMultisampled'
  | 'loadDepthMultisampled'
  | 'depthSample'
  | 'storageRead'
  | 'storageArrayRead'
  | 'storageWrite'
  | 'storageArrayWrite'
  | 'storedValue'
  | 'measured2d'
  | 'measuredCube'
  | 'measured3d'
  | 'measured1d'
  | 'measuredMultisampled'
  | 'measuredDepth'
  | 'measuredDepthMultisampled'
  | 'measuredStorage'
  | 'measuredStorage3d'
  | 'size2d'
  | 'size3d'
  | 'size2dAtLevel'
  | 'faceSizeAtLevel'
  | 'size3dAtLevel'
  | 'width1dAtLevel'
  | 'depthSizeAtLevel'
  | 'queriedMultisampled'
  | 'sampleCount'
  | 'queriedCubeArray'
  | 'queriedDepthCubeArray'
  | 'queriedDepth2dArray'
  | 'queried2dArray'
  | 'queriedStorageArray'
  | 'layerCount';

export type TextureTexts = Readonly<Record<TextureTextName, string>> & {
  gradientX(type: string): string;
  gradientY(type: string): string;
};
