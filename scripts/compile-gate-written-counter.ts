// The programs of issue 2692 for the compile gate: a call takes the counter of a constant loop by
// reference. The unroll once wrote the call with a literal in the place of the counter, which Tint
// and ANGLE refuse.

const ENTRY = (body: string): string => `"use typeshade";
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 {
  let s = p.x;
  for (let j = 0; j < 4; j++) { ${body} s += 1.; }
  return vec4(s);
}
`;

export const WRITTEN_COUNTER_SOURCES: readonly { readonly id: string; readonly source: string }[] =
  [
    {
      id: 'written-counter/closure',
      source: ENTRY('const h = (): void => { j += 1; }; h();'),
    },
    {
      id: 'written-counter/closure in a closure',
      source: ENTRY('const g = (): void => { j += 1; }; const h = (): void => { g(); }; h();'),
    },
  ];
