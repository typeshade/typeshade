import { WGSL_FUNCTION_ANCHORS } from '../wgsl-spec/anchors.js';
import type { TsDocLink } from './tsdoc.js';

const WGSL_SPECIFICATION = 'https://gpuweb.github.io/gpuweb/wgsl/';
const TYPESHADE_REFERENCE = 'https://typeshade.dev/reference/';

export function functionLinks(name: string): TsDocLink[] {
  const anchor = Object.hasOwn(WGSL_FUNCTION_ANCHORS, name)
    ? WGSL_FUNCTION_ANCHORS[name]
    : undefined;
  return [
    ...(anchor === undefined
      ? []
      : [{ url: `${WGSL_SPECIFICATION}#${anchor}`, text: 'WGSL specification' }]),
    { url: `${TYPESHADE_REFERENCE}functions/${name}/`, text: 'TypeShade reference' },
  ];
}
