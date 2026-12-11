export type Wrapping = (expression: string, type: string) => string;

export const WRAPPINGS: Readonly<Record<string, Wrapping>> = {
  plain: (expression) => expression,
  parenthesized: (expression) => `(${expression})`,
  'doubly parenthesized': (expression) => `((${expression}))`,
  'non-null': (expression) => `(${expression})!`,
  'as the same type': (expression, type) => `(${expression}) as ${type}`,
  'satisfies the same type': (expression, type) => `(${expression}) satisfies ${type}`,
};

export const MODULE = (declarations: string, body: string): string => `"use typeshade"
${declarations}
@fragment export function fs(): vec4 {
  const v = vec3(1., 2., 3.); const q = vec3(.5, .5, .5);
${body}
  return vec4(1.);
}
`;

export interface Place {
  readonly source: (wrapped: string, type: string) => string;
  readonly operand?: string;
}

export const PLACES: Readonly<Record<string, Place>> = {
  'a declaration': { source: (w, t) => MODULE('', `  const a: ${t} = ${w};`) },
  'a return': { source: (w, t) => MODULE('', `  const f = (): ${t} => { return ${w}; };`) },
  'an arrow body': { source: (w, t) => MODULE('', `  const f = (): ${t} => ${w};`) },
  'a parameter default of a local arrow': {
    source: (w, t) => MODULE('', `  const f = (x: ${t} = ${w}) => x;`),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'a parameter default of a nested function declaration': {
    source: (w, t) => MODULE('', `  function inner(x: ${t} = ${w}): ${t} {\n    return x;\n  }`),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'a parameter default of a function expression': {
    source: (w, t) => MODULE('', `  const f = function (x: ${t} = ${w}) {\n    return x;\n  };`),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'an array default of a local arrow': {
    source: (w, t) => MODULE('', `  const f = (x: array<${t}, 1> = [${w}]) => x;`),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'a parameter default of a top-level function': {
    source: (w, t) => MODULE(`function h(x: ${t} = ${w}): ${t} {\n  return x;\n}`, ''),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'an array default of a top-level function': {
    source: (w, t) =>
      MODULE(`function h(x: array<${t}, 1> = [${w}]): ${t} {\n  return x[0];\n}`, ''),
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'an argument': {
    source: (w, t) =>
      MODULE(`function g(a: ${t}): f32 {\n  return a.x;\n}`, `  const r = g(${w});`),
  },
  'an argument of an overloaded function': {
    source: (w) => MODULE('', `  const r = max(${w}, q);`),
  },
  'an array literal argument': {
    source: (w, t) =>
      MODULE(
        `function h(a: array<${t}, 2>): f32 {\n  return a[0].x;\n}`,
        `  const r = h([${w}, q]);`,
      ),
  },
  'an array element': {
    source: (w, t) => MODULE('', `  const xs: array<${t}, 2> = [${w}, ${t}(1.)];`),
  },
  'an assignment': { source: (w, t) => MODULE('', `  let a = ${t}(1.);\n  a = ${w};`) },
  'a branch of a conditional': {
    source: (w, t) => MODULE('', `  const a: ${t} = v.x > 0. ? ${w} : ${t}(1.);`),
  },
  'a field initializer': {
    source: (w, t) =>
      `"use typeshade"\nclass K {\n  a: ${t} = ${w};\n}\n@fragment export function fs(): vec4 {\n  return vec4(1.);\n}\n`,
    operand: 'vec3(1., 2., 3.) * 2.',
  },
  'an operand of ===': { source: (w) => MODULE('', `  const b = all(${w} === q);`) },
  'an operand of <': { source: (w) => MODULE('', `  const b = all((${w}) < q);`) },
};

export const OPERAND = 'v * 2.';
