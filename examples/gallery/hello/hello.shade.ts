"use typeshade";

@vertex
export function vs(i: builtin<"vertex_index">): vec4 {
  let x = -0.8;
  let y = -0.8;
  if (i === 1) {
    x = 0.8;
  }
  if (i === 2) {
    x = 0;
    y = 0.8;
  }
  return vec4(x, y, 0, 1);
}

@fragment
export function fs(): vec4 {
  return vec4(1, 0, 0, 1);
}
