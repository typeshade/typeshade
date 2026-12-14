import { docOf } from '../docs/doc-of.js';
import { FUNCTION_DOCS } from '../docs.js';
import { renderJSDoc } from './type-docs.js';

export const DATA_PACKING_DTS = `${renderJSDoc(docOf(FUNCTION_DOCS, 'quantizeToF16'))}
declare function quantizeToF16(e: f32): f32
${renderJSDoc(docOf(FUNCTION_DOCS, 'quantizeToF16'))}
declare function quantizeToF16<T extends vec2 | vec3 | vec4>(e: T): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4x8unorm'))}
declare function pack4x8unorm(e: vec4): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4x8snorm'))}
declare function pack4x8snorm(e: vec4): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack4x8unorm'))}
declare function unpack4x8unorm(e: u32): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack4x8snorm'))}
declare function unpack4x8snorm(e: u32): vec4
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack2x16float'))}
declare function pack2x16float(e: vec2): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack2x16unorm'))}
declare function pack2x16unorm(e: vec2): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack2x16snorm'))}
declare function pack2x16snorm(e: vec2): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack2x16float'))}
declare function unpack2x16float(e: u32): vec2
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack2x16unorm'))}
declare function unpack2x16unorm(e: u32): vec2
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack2x16snorm'))}
declare function unpack2x16snorm(e: u32): vec2
${renderJSDoc(docOf(FUNCTION_DOCS, 'workgroupUniformLoad'))}
declare function workgroupUniformLoad<T>(w: T): T
${renderJSDoc(docOf(FUNCTION_DOCS, 'dot4U8Packed'))}
declare function dot4U8Packed(a: u32, b: u32): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'dot4I8Packed'))}
declare function dot4I8Packed(a: u32, b: u32): i32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4xU8'))}
declare function pack4xU8(e: vec4u): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4xU8Clamp'))}
declare function pack4xU8Clamp(e: vec4u): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4xI8'))}
declare function pack4xI8(e: vec4i): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'pack4xI8Clamp'))}
declare function pack4xI8Clamp(e: vec4i): u32
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack4xU8'))}
declare function unpack4xU8(e: u32): vec4u
${renderJSDoc(docOf(FUNCTION_DOCS, 'unpack4xI8'))}
declare function unpack4xI8(e: u32): vec4i
${renderJSDoc(docOf(FUNCTION_DOCS, 'bitcast'))}
declare function bitcast<T extends u32 | f32 | vec2u | vec3u | vec4u | vec2 | vec3 | vec4>(e: BitcastArg<T>): T

`;
