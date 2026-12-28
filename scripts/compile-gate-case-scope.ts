// The programs of issue 3305 for the compile gate: a name that a case clause declares without
// braces, beside an outer one. The read after the switch once named the inner variable, which is
// out of scope there in WGSL and in GLSL.

const ENTRY = (top: string, body: string): string => `"use typeshade";
${top}
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 {
  let s = p.x;
  ${body}
  return vec4(s);
}
`;

const CLAUSES = `switch (i32(p.y)) {
    case 0: let x = p.x * 6.; x += 1.; s += x; break;
    case 1: case 2: s += 2.; break;
    default: const y = vec2(p.x, 3.); s += y.x * y.y;
  }`;

export const CASE_SCOPE_SOURCES: readonly {
  readonly id: string;
  readonly source: string;
}[] = [
  {
    id: 'case-scope/outer local',
    source: ENTRY('', `let x = p.y; let y = p.z; ${CLAUSES} x += 1.; s += x + y;`),
  },
  {
    id: 'case-scope/outer local in a loop',
    source: ENTRY(
      '',
      `let x = p.y; let y = p.z; for (let j = 0; j < i32(p.z); j++) { ${CLAUSES} s += x + y; }`,
    ),
  },
  {
    id: 'case-scope/module constant and variable',
    source: ENTRY('const y = 3.; let x = 4.;', `${CLAUSES} x += p.x; s += x + y;`),
  },
  {
    id: 'case-scope/two switches',
    source: ENTRY('', `${CLAUSES} ${CLAUSES} let x = 5.; x += p.x; s += x;`),
  },
];
