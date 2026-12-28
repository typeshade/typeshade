export interface FormatCase {
  name: string;
  input: string;
  output: string;
}

const entry = (attributes: string) => `"use typeshade";\n\n${attributes}\nexport function k() {}\n`;

export const RULE_8_1_FORMS: FormatCase[] = [
  '@vertex',
  '@fragment',
  '@compute',
  '@compute()',
  '@compute([64])',
  '@compute([8, 8])',
  '@compute([8, 8, 2])',
  '@compute([8, 8])\n@workgroup_size([4])',
].map((attributes) => ({
  name: `the form ${attributes.replace('\n', ' ')}`,
  input: `"use typeshade";\n\n${attributes.replace('\n', ' ')} export function k(){}`,
  output: entry(attributes),
}));

export const PLACEMENT_CASES: FormatCase[] = [
  {
    name: 'a stage attribute after export stays inline',
    input: 'export   @vertex   function vs(){}',
    output: 'export @vertex function vs() {}\n',
  },
  {
    name: 'a declaration with no export',
    input: '@fragment function fs(){}',
    output: '@fragment\nfunction fs() {}\n',
  },
  {
    name: 'a namespace entry, exported and not exported',
    input: 'namespace N { @vertex export function vs(){} @fragment function fs(){} }',
    output:
      'namespace N {\n  @vertex\n  export function vs() {}\n  @fragment\n  function fs() {}\n}\n',
  },
  {
    name: 'the mark of a host function',
    input:
      '@pure   declare function h(x: f32): f32;\nexport @pure declare function g(x: f32): f32;',
    output:
      '@pure\ndeclare function h(x: f32): f32;\nexport @pure declare function g(x: f32): f32;\n',
  },
  {
    name: 'several attributes keep their order',
    input: '@compute([8, 8]) @workgroup_size([4]) export function k(){}',
    output: '@compute([8, 8])\n@workgroup_size([4])\nexport function k() {}\n',
  },
  {
    name: 'a function nested in a function',
    input: 'function outer(){ @fragment function inner(){} }',
    output: 'function outer() {\n  @fragment\n  function inner() {}\n}\n',
  },
  {
    name: 'an overload signature',
    input: '@vertex function ov(): void;\nfunction ov(){}',
    output: '@vertex\nfunction ov(): void;\nfunction ov() {}\n',
  },
  {
    name: 'a default export keeps the attribute before export default',
    input: '@fragment export default function d(){}',
    output: '@fragment\nexport default function d() {}\n',
  },
  {
    name: 'a parameter attribute stays inline',
    input: 'function f(@location(0)   x: f32, @builtin("position") p: vec4){ return x }',
    output: 'function f(@location(0) x: f32, @builtin("position") p: vec4) {\n  return x;\n}\n',
  },
  {
    name: 'a parameter attribute of a function expression',
    input: 'const b = function (@location(1) y: f32) { return y };',
    output: 'const b = function (@location(1) y: f32) {\n  return y;\n};\n',
  },
  {
    name: 'a struct written as a class keeps its field attributes as stock Prettier prints them',
    input: 'class VsOut { @builtin("position")   pos: vec4; @location(0) uv: vec2 }',
    output: 'class VsOut {\n  @builtin("position") pos: vec4;\n  @location(0) uv: vec2;\n}\n',
  },
  {
    name: 'a binding with its bind group',
    input:
      'declare const tint:   group<1, uniform<vec4>>;\n@fragment export function fs(): vec4 { return tint }',
    output:
      'declare const tint: group<1, uniform<vec4>>;\n@fragment\nexport function fs(): vec4 {\n  return tint;\n}\n',
  },
  {
    name: 'blank lines around a decorated function stay as for any statement',
    input:
      'const a = 1;\n\n\n@vertex\nexport function vs(){}\n\nconst b = 2;\n@fragment\nexport function fs(){}',
    output:
      'const a = 1;\n\n@vertex\nexport function vs() {}\n\nconst b = 2;\n@fragment\nexport function fs() {}\n',
  },
  {
    name: 'a long argument list breaks as an array does',
    input:
      '@compute([someVeryLongWorkgroupSizeName, anotherVeryLongWorkgroupSizeName, yetAnotherLongName]) export function k(){}',
    output:
      '@compute([\n  someVeryLongWorkgroupSizeName,\n  anotherVeryLongWorkgroupSizeName,\n  yetAnotherLongName,\n])\nexport function k() {}\n',
  },
];

export const COMMENT_CASES: FormatCase[] = [
  {
    name: 'a comment before the attribute',
    input: '// the entry\n@vertex export function vs(){}',
    output: '// the entry\n@vertex\nexport function vs() {}\n',
  },
  {
    name: 'a comment after the attribute, at the end of its line',
    input: '@vertex // the entry\nexport function vs(){}',
    output: '@vertex // the entry\nexport function vs() {}\n',
  },
  {
    name: 'a comment between the attribute and export',
    input: '@vertex /* the entry */ export function vs(){}',
    output: '@vertex /* the entry */\nexport function vs() {}\n',
  },
  {
    name: 'a comment on its own line between the attribute and export',
    input: '@vertex\n// the entry\nexport function vs(){}',
    output: '@vertex\n// the entry\nexport function vs() {}\n',
  },
  {
    name: 'a comment inside the arguments',
    input: '@compute([\n 64, // x\n 1,\n])\nexport function k(){}',
    output: '@compute([\n  64, // x\n  1,\n])\nexport function k() {}\n',
  },
  {
    name: 'a comment between two attributes',
    input: '@compute([8, 8]) /* between */ @workgroup_size([4]) export function k(){}',
    output: '@compute([8, 8]) /* between */\n@workgroup_size([4])\nexport function k() {}\n',
  },
  {
    name: 'a comment between export and the attribute',
    input: 'export /* inline */ @vertex function vs(){}',
    output: 'export /* inline */ @vertex function vs() {}\n',
  },
  {
    name: 'a comment after a parameter attribute',
    input: 'function f(@location(0) /* uv */ x: f32){}',
    output: 'function f(@location(0) /* uv */ x: f32) {}\n',
  },
  {
    name: 'a JSDoc block before the attribute',
    input: '/**\n * The entry.\n */\n@vertex\nexport function vs(){}',
    output: '/**\n * The entry.\n */\n@vertex\nexport function vs() {}\n',
  },
];

export const REVIEW_CASES: FormatCase[] = [
  {
    name: 'prettier-ignore keeps a decorated function as written, once',
    input: '// prettier-ignore\n@vertex\nexport function   vs( ) {}',
    output: '// prettier-ignore\n@vertex\nexport function   vs( ) {}\n',
  },
  {
    name: 'prettier-ignore keeps a decorated parameter as written, once',
    input: 'function f(\n  // prettier-ignore\n  @location(0)   x: f32) {}',
    output: 'function f(\n  // prettier-ignore\n  @location(0)   x: f32,\n) {}\n',
  },
  {
    name: 'a line comment after a decorator written after export stays before function',
    input: 'export @vertex // c\nfunction vs() {\n  return 1;\n}',
    output: 'export @vertex // c\nfunction vs() {\n  return 1;\n}\n',
  },
  {
    name: 'a line comment after a parameter attribute stays before the parameter',
    input: 'function f(@location(0) // c\n x: f32) {}',
    output: 'function f(\n  @location(0) // c\n  x: f32,\n) {}\n',
  },
  {
    name: 'an own-line comment after a parameter attribute stays before the parameter',
    input: 'function f(@location(0)\n// own\n x: f32) {}',
    output: 'function f(\n  @location(0)\n  // own\n  x: f32,\n) {}\n',
  },
  {
    name: 'a line comment between two decorators after export stays between them',
    input: 'export @compute([8, 8]) // c\n@workgroup_size([4]) function k(){ return 1; }',
    output: 'export @compute([8, 8]) // c\n@workgroup_size([4]) function k() {\n  return 1;\n}\n',
  },
  {
    name: 'a line comment between two parameter attributes stays between them',
    input: 'function f(@builtin(position) // c\n @invariant p: vec4f, q: f32){}',
    output: 'function f(\n  @builtin(position) // c\n  @invariant p: vec4f,\n  q: f32,\n) {}\n',
  },
  {
    name: 'a parameter attribute of an object literal method',
    input: 'const o = { m(@location(0) x: f32) {} };',
    output: 'const o = { m(@location(0) x: f32) {} };\n',
  },
  {
    name: 'a quoted class field keeps its quotes, as with the parser typescript',
    input: 'class A { "a" = 1 }\n@vertex export function vs(){}',
    output: 'class A {\n  "a" = 1;\n}\n@vertex\nexport function vs() {}\n',
  },
];

export const ALL_CASES: FormatCase[] = [
  ...RULE_8_1_FORMS,
  ...PLACEMENT_CASES,
  ...COMMENT_CASES,
  ...REVIEW_CASES,
];
