"use typeshade";

function bump(p: vec2, centre: vec2, radius: f32, height: f32): f32 {
  const d = p - centre;
  return height * exp(-dot(d, d) / (radius * radius));
}

export function rockHeight(p: vec2): f32 {
  return (
    bump(p, vec2(50, 10), 3.2, 2.6) +
    bump(p, vec2(36, -24), 2.4, 1.9) +
    bump(p, vec2(58, 38), 2, 1.3) +
    bump(p, vec2(44, -60), 3.5, 2.2)
  );
}

export function shoreLine(z: f32): f32 {
  return 70 + 18 * sin(z * 0.025) + 6 * sin(z * 0.07 + 1);
}

export function terrainHeight(p: vec2): f32 {
  const dx = p.x - shoreLine(p.y);
  const slope = 0.045 * dx - 0.0006 * max(-dx - 30, 0) ** 2;
  const ripple = 0.025 * sin(p.x * 0.9 + 2 * sin(p.y * 0.3));
  return slope + ripple + rockHeight(p);
}
