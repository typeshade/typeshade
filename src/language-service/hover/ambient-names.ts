import { WGSL_BUILTIN_TYPES } from '../../core/sot.js';
import { ATTRIBUTE_DOCS, BUILTIN_DOCS, TYPE_DOCS } from '../docs.js';
import {
  attributeSee,
  referenceUrl,
  typeSee,
  wgslBuiltinValueAnchor,
  wgslUrl,
} from '../ambient/reference-links.js';
import type { TsDocLink } from '../ambient/tsdoc.js';
import { TYPE_PARAMETER_DOCS } from '../ambient/type-parameter-docs.js';
import type { HoverName, HoverTag } from './name-model.js';
import { spellShaderType } from './spell-type.js';

export const seeTags = (links: readonly TsDocLink[]): readonly HoverTag[] =>
  links.map((link) => ({ name: 'see', text: `[${link.text}](${link.url})` }));

export function typeNameHover(name: string): HoverName {
  const typeParameters = Object.hasOwn(TYPE_PARAMETER_DOCS, name) ? TYPE_PARAMETER_DOCS[name]! : [];
  return {
    signature: `type ${name}`,
    facts: [],
    documentation: TYPE_DOCS[name] ?? '',
    tags: [
      ...typeParameters.map((p): HoverTag => ({
        name: 'typeParam',
        parameter: p.name,
        text: p.text,
      })),
      ...seeTags(typeSee(name)),
    ],
  };
}

export function attributeHover(name: string): HoverName {
  return {
    signature: `@${name}`,
    facts: [],
    documentation: ATTRIBUTE_DOCS[name] ?? '',
    tags: seeTags(attributeSee(name)),
  };
}

export function builtinValueHover(id: string): HoverName {
  const type = Object.hasOwn(WGSL_BUILTIN_TYPES, id)
    ? WGSL_BUILTIN_TYPES[id as keyof typeof WGSL_BUILTIN_TYPES]
    : undefined;
  const anchor = wgslBuiltinValueAnchor(id);
  return {
    signature: `(builtin value) "${id}"${type === undefined ? '' : `: ${spellShaderType(type)}`}`,
    facts: [],
    documentation: BUILTIN_DOCS[id] ?? '',
    tags: seeTags([
      ...(anchor === undefined ? [] : [{ url: wgslUrl(anchor), text: 'WGSL specification' }]),
      { url: referenceUrl('builtin-values', id), text: 'TypeShade reference' },
    ]),
  };
}
