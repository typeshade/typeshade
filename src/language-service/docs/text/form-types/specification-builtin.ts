import type { ParamAndResult, ParamsAndResult } from './facts.js';
import type { ShapingTexts } from './specification-shapes.js';

export type UnaryName =
  | 'abs'
  | 'acos'
  | 'acosh'
  | 'asin'
  | 'asinh'
  | 'atan'
  | 'atanh'
  | 'ceil'
  | 'cos'
  | 'cosh'
  | 'exp'
  | 'exp2'
  | 'floor'
  | 'fract'
  | 'log'
  | 'log2'
  | 'round'
  | 'sign'
  | 'sin'
  | 'sinh'
  | 'sqrt'
  | 'tan'
  | 'tanh'
  | 'trunc'
  | 'degrees'
  | 'radians'
  | 'inverseSqrt'
  | 'saturate';

export type BitCountName =
  | 'countOneBits'
  | 'reverseBits'
  | 'countLeadingZeros'
  | 'countTrailingZeros'
  | 'firstLeadingBit'
  | 'firstTrailingBit';

export type DerivativeName =
  | 'dpdx'
  | 'dpdy'
  | 'fwidth'
  | 'dpdxCoarse'
  | 'dpdxFine'
  | 'dpdyCoarse'
  | 'dpdyFine'
  | 'fwidthCoarse'
  | 'fwidthFine';

export type Extremum = 'min' | 'max';
export type Quantifier = 'any' | 'all';

export interface BitTexts {
  readonly counting: Readonly<Record<BitCountName, ParamAndResult>>;
  readonly extract: ParamsAndResult;
  readonly insert: ParamsAndResult;
  readonly ldexp: {
    readonly value: string;
    readonly returns: string;
    readonly vectorExponent: string;
    readonly scalarExponent: string;
    readonly genericExponent: string;
    readonly valueType: string;
    readonly exponentType: string;
  };
}

export interface ComparisonTexts {
  readonly extremum: {
    readonly values: Readonly<Record<Extremum, ParamsAndResult>>;
    vectorParam(type: string): string;
    scalarParam(scalarType: string): string;
    broadcastResult(which: Extremum, type: string): string;
    wideFirst(type: string): string;
    wideSecond(type: string): string;
    wideResult(which: Extremum, type: string): string;
    readonly wideScalarParam: string;
    readonly elementType: string;
    readonly arrayParam: string;
    readonly arrayResult: Readonly<Record<Extremum, string>>;
    readonly arraySummary: Readonly<Record<Extremum, string>>;
  };
  readonly step: ParamsAndResult;
  readonly clamp: ParamsAndResult;
  readonly smoothstep: ParamsAndResult;
  readonly fma: ParamsAndResult;
  readonly atan2: ParamsAndResult;
  readonly atanOfPointSummary: string;
}

export interface GeometryTexts {
  readonly length: LengthTexts;
  readonly distance: LengthTexts;
  readonly dot: {
    readonly params: readonly string[];
    readonly vectorResult: string;
    readonly genericResult: string;
  };
  readonly normalize: ParamsAndResult;
  readonly reflect: ParamsAndResult;
  readonly faceForward: ParamsAndResult;
  readonly refract: ParamsAndResult;
  readonly cross: {
    readonly type: string;
    readonly params: readonly string[];
    readonly returns: string;
    readonly vec3Params: readonly string[];
    readonly vec3Result: string;
  };
  transposeParam(columns: string, rows: string): string;
  transposeResult(columns: string, rows: string): string;
  wideTransposeParam(size: string): string;
  wideTransposeResult(size: string): string;
  determinantParam(size: string): string;
  readonly determinantResult: string;
}

export interface LengthTexts {
  readonly params: readonly string[];
  readonly vectorResult: string;
  readonly scalarResult: string;
  readonly genericResult: string;
}

export interface SelectionTexts {
  readonly vectorType: string;
  readonly byVector: ParamsAndResult;
  readonly byBool: ParamsAndResult;
  readonly scalar: ParamsAndResult & {
    readonly falseType: string;
    readonly trueType: string;
  };
  readonly generic: ParamsAndResult & { readonly type: string };
  readonly whole: ParamsAndResult & { readonly type: string };
  readonly test: {
    readonly scalar: ParamAndResult;
    readonly vectorType: string;
    readonly vectorParam: string;
    vectorResult(quantifier: Quantifier): string;
    readonly eitherParam: string;
    eitherResult(quantifier: Quantifier): string;
  };
}

export interface InterpolationTexts {
  readonly ends: readonly string[];
  readonly returns: string;
  readonly scalarFactor: string;
  readonly vectorFactor: string;
  readonly factor: string;
  broadcast(type: string): ParamsAndResult;
}

export interface OtherTexts {
  readonly tupleArray: ParamAndResult & { readonly type: string };
  readonly listArray: ParamAndResult & {
    readonly type: string;
    readonly length: string;
  };
  readonly quantize: ParamAndResult;
  readonly quantizeVector: ParamAndResult & { readonly type: string };
  readonly uniformLoad: ParamAndResult & { readonly type: string };
  readonly dot4U8: ParamsAndResult;
  readonly dot4I8: ParamsAndResult;
  readonly bitcast: ParamAndResult & { readonly type: string };
}

export interface SpecificationBuiltinTexts {
  readonly shaping: ShapingTexts;
  readonly bits: BitTexts;
  readonly comparison: ComparisonTexts;
  readonly derivatives: {
    readonly param: string;
    readonly returns: Readonly<Record<DerivativeName, string>>;
  };
  readonly geometry: GeometryTexts;
  readonly interpolation: InterpolationTexts;
  readonly other: OtherTexts;
  readonly selection: SelectionTexts;
  readonly unary: Readonly<Record<UnaryName, ParamAndResult>>;
}
