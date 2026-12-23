// A source that nests deeper than the stack of the wasm build allows (change 0198, review round 2).
export function deepSource(): string {
  let nested = 'x';
  for (let i = 0; i < 3000; i++) nested = `(${nested} + 1.)`;
  return `"use typeshade";\nexport function f(x: f32): f32 { return ${nested}; }\n`;
}
