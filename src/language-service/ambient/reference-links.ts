import {
  WGSL_ATTRIBUTE_ANCHORS,
  WGSL_BUILTIN_VALUE_ANCHORS,
  WGSL_TYPE_ANCHORS,
} from '../wgsl-spec/anchors.js';
import type { TsDocLink } from './tsdoc.js';

export type ReferenceKind =
  'types' | 'attributes' | 'builtin-values' | 'functions' | 'constants' | 'math';

export const WGSL_SPEC_URL = 'https://gpuweb.github.io/gpuweb/wgsl/';
export const MDN_MATH_URL =
  'https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Math';
export const REFERENCE_URL = 'https://typeshade.dev/reference/';
export const MATH_INDEX_URL = `${REFERENCE_URL}math/`;

export const referenceUrl = (kind: ReferenceKind, name: string): string =>
  `${REFERENCE_URL}${kind}/${name}/`;

export const wgslUrl = (anchor: string): string => `${WGSL_SPEC_URL}#${anchor}`;

export const seeReference = (kind: ReferenceKind, name: string): TsDocLink => ({
  url: referenceUrl(kind, name),
  text: 'TypeShade reference',
});

export const seeWgsl = (anchor: string): TsDocLink => ({
  url: wgslUrl(anchor),
  text: 'WGSL specification',
});

export const seeMdn = (member?: string): TsDocLink => ({
  url: member === undefined ? MDN_MATH_URL : `${MDN_MATH_URL}/${member}`,
  text: 'ECMAScript (MDN)',
});

function aliasBase(name: string): string | undefined {
  const suffixed = /^(vec[234]|mat[234]x[234])[fiub]$/.exec(name);
  if (suffixed !== null) return suffixed[1];
  const square = /^mat([234])$/.exec(name);
  return square === null ? undefined : `mat${square[1]}x${square[1]}`;
}

export function wgslTypeAnchor(name: string): string | undefined {
  const base = aliasBase(name);
  return Object.hasOwn(WGSL_TYPE_ANCHORS, name)
    ? WGSL_TYPE_ANCHORS[name]
    : base === undefined
      ? undefined
      : WGSL_TYPE_ANCHORS[base];
}

export const wgslAttributeAnchor = (name: string): string | undefined =>
  Object.hasOwn(WGSL_ATTRIBUTE_ANCHORS, name) ? `${WGSL_ATTRIBUTE_ANCHORS[name]}` : undefined;

export const wgslBuiltinValueAnchor = (name: string): string | undefined =>
  Object.hasOwn(WGSL_BUILTIN_VALUE_ANCHORS, name)
    ? `${WGSL_BUILTIN_VALUE_ANCHORS[name]}`
    : undefined;

export function typeSee(name: string): readonly TsDocLink[] {
  const anchor = wgslTypeAnchor(name);
  return [...(anchor === undefined ? [] : [seeWgsl(anchor)]), seeReference('types', name)];
}

export function attributeSee(name: string): readonly TsDocLink[] {
  const anchor = wgslAttributeAnchor(name);
  return [...(anchor === undefined ? [] : [seeWgsl(anchor)]), seeReference('attributes', name)];
}
