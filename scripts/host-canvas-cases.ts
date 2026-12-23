export const WIDTH = 7;
export const HEIGHT = 5;
export const LOW = 64;
export const HOST_COLOUR = [200, 100, 50, 64] as const;

export const CONTEXTS = [
  { name: 'default attributes', multisampled: true, alpha: true, attributes: undefined },
  { name: 'antialias off', multisampled: false, alpha: true, attributes: { antialias: false } },
  { name: 'alpha off', multisampled: true, alpha: false, attributes: { alpha: false } },
  {
    name: 'alpha and antialias off',
    multisampled: false,
    alpha: false,
    attributes: { alpha: false, antialias: false },
  },
] as const;

export const PATHS = ['call', 'runtime', 'device', 'load', 'clear'] as const;
export type HostCanvasPath = (typeof PATHS)[number];

export const SOURCE = `"use typeshade";

declare const low: uniform<f32>;

@vertex
export function whole(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32((i << 1) & 2) * 2. - 1., f32(i & 2) * 2. - 1., 0., 1.);
}

@fragment
export function ramp(p: builtin<"position">): vec4 {
  return vec4(floor(p.x) * 30. / 255., floor(p.y) * 50. / 255., low / 255., 128. / 255.);
}
`;

export interface HostCanvasRun {
  readonly path: HostCanvasPath;
  readonly context: string;
  readonly samples: number;
  readonly pixels: readonly number[];
  readonly before: Readonly<Record<string, string>>;
  readonly after: Readonly<Record<string, string>>;
  readonly error: number;
  readonly failure?: string;
}

export interface HostCanvasReport {
  readonly runs: readonly HostCanvasRun[];
}

export function wantedPixels(path: HostCanvasPath, alpha: boolean): number[] {
  const out: number[] = [];
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      if (path === 'clear' || (path === 'load' && y >= 2))
        out.push(
          ...(path === 'load' && x === 0 && y === HEIGHT - 1
            ? [0, 0, 0, alpha ? 0 : 255]
            : [...HOST_COLOUR.slice(0, 3), alpha ? HOST_COLOUR[3] : 255]),
        );
      else out.push(x * 30, y * 50, LOW, alpha ? 128 : 255);
    }
  return out;
}
