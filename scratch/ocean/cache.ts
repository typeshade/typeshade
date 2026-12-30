export const CACHE_VERSION = 1;

export interface FileEntry {
  bytes: number;
  sha256: string;
  dims: number[];
  layout: string;
}

export interface Manifest {
  version: number;
  commit: string;
  createdAt: string;
  adapter: string;
  userAgent: string;
  endianness: 'little';
  params: Record<string, string>;
  ocean: Record<string, number>;
  terrain: Record<string, number>;
  scene: { time: number; t: number; dt: number; wetT: number; sunElevation: number; sunAzimuth: number; chlorophyll: number; exposure: number; open: number };
  sizes: { terrainN: number; cascadeN: number; cascades: number; foamN: number; sky: [number, number] };
  map: null | { size: number; texel: number; origin: [number, number]; levels: number; atlas: [number, number]; centre: [number, number] };
  light: { key: string; sun: number[]; sky: number[]; transmittance: number[] };
  probe: unknown;
  timings: unknown;
  files: Record<string, FileEntry>;
}

export interface Need {
  terrainN: number;
  cascadeN: number;
  cascades: number;
  foamN: number;
  sky: [number, number];
  map: boolean;
  open: number;
  sunElevation: number;
  sunAzimuth: number;
}

export const BASE_FILES = ['terrain.f32', 'disp.f32', 'slope.f32', 'foam.f32', 'wet.f32', 'surf.f32', 'sky.f32'];
export const MAP_FILES = ['map.f32', 'pyramid.f32'];

const BYTES_PER_TEXEL = 16;

export function normalizeDir(dir: string): string {
  return dir.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^cache\//, '').replace(/\/+$/, '');
}

export function expectedBytes(m: Manifest): Record<string, number> {
  const t = m.sizes;
  const sizes: Record<string, number> = {
    'terrain.f32': t.terrainN * t.terrainN * BYTES_PER_TEXEL,
    'disp.f32': t.cascadeN * t.cascadeN * t.cascades * BYTES_PER_TEXEL,
    'slope.f32': t.cascadeN * t.cascadeN * t.cascades * BYTES_PER_TEXEL,
    'foam.f32': t.foamN * t.foamN * BYTES_PER_TEXEL,
    'wet.f32': t.terrainN * t.terrainN * BYTES_PER_TEXEL,
    'surf.f32': t.terrainN * t.terrainN * BYTES_PER_TEXEL,
    'sky.f32': t.sky[0] * t.sky[1] * BYTES_PER_TEXEL,
  };
  if (m.map) {
    const size = m.map.size;
    sizes['map.f32'] = size * size * BYTES_PER_TEXEL;
    sizes['pyramid.f32'] = m.map.atlas[0] * m.map.atlas[1] * 8;
  }
  return sizes;
}

export function mismatches(m: Manifest, need: Need, params: URLSearchParams): string[] {
  const bad: string[] = [];
  const want = (what: string, got: unknown, expected: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(expected)) bad.push(`${what}: cache has ${JSON.stringify(got)}, renderer needs ${JSON.stringify(expected)}`);
  };
  want('version', m.version, CACHE_VERSION);
  want('endianness', m.endianness, 'little');
  want('terrainN', m.sizes?.terrainN, need.terrainN);
  want('cascadeN', m.sizes?.cascadeN, need.cascadeN);
  want('cascades', m.sizes?.cascades, need.cascades);
  want('foamN', m.sizes?.foamN, need.foamN);
  want('sky', m.sizes?.sky, need.sky);
  want('scene.open', m.scene?.open, need.open);
  want('scene.sunElevation', m.scene?.sunElevation, need.sunElevation);
  want('scene.sunAzimuth', m.scene?.sunAzimuth, need.sunAzimuth);
  if (need.map && !m.map) bad.push('map: the renderer uses the combined map (usemap=1) and the cache has none');
  const files = need.map ? [...BASE_FILES, ...MAP_FILES] : BASE_FILES;
  const sizes = m.sizes ? expectedBytes(m) : {};
  for (const name of files) {
    const f = m.files?.[name];
    if (!f) { bad.push(`file ${name}: missing from the manifest`); continue; }
    if (f.bytes !== sizes[name]) bad.push(`file ${name}: manifest says ${f.bytes} bytes, its resolution gives ${sizes[name]}`);
    if (!/^[0-9a-f]{64}$/.test(f.sha256)) bad.push(`file ${name}: sha256 is not 64 hex digits`);
  }
  const fixed: [string, number | undefined][] = [['t', m.scene?.t], ['dt', m.scene?.dt], ['sun', m.scene?.sunElevation], ['saz', m.scene?.sunAzimuth]];
  for (const [key, value] of fixed) if (params.has(key) && Number(params.get(key)) !== value) bad.push(`parameter ${key}=${params.get(key)} contradicts the cache (${value}); the cache fixes it`);
  for (const [key, value] of Object.entries(m.ocean ?? {})) if (params.has(key) && Number(params.get(key)) !== value) bad.push(`parameter ${key}=${params.get(key)} contradicts the cache (${value}); the cache fixes it`);
  return bad;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const bytesOf = (f: Float32Array) => new Uint8Array(f.buffer, f.byteOffset, f.byteLength);

export async function fetchManifest(dir: string): Promise<Manifest> {
  const res = await fetch(`/cache/${dir}/manifest.json`);
  if (!res.ok) throw new Error(`cache ${dir}: manifest.json is not served (HTTP ${res.status}); run the prepare mode first`);
  return (await res.json()) as Manifest;
}

export async function fetchVerified(dir: string, name: string, entry: FileEntry): Promise<Float32Array> {
  const res = await fetch(`/cache/${dir}/${name}`);
  if (!res.ok) throw new Error(`cache ${dir}: ${name} is not served (HTTP ${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength !== entry.bytes) throw new Error(`cache ${dir}: ${name} has ${bytes.byteLength} bytes, manifest says ${entry.bytes}`);
  const hash = await sha256Hex(bytes);
  if (hash !== entry.sha256) throw new Error(`cache ${dir}: ${name} sha256 ${hash} does not match the manifest ${entry.sha256}`);
  return new Float32Array(bytes.buffer, 0, bytes.byteLength / 4);
}

const CHUNK = 0x8000;
export function exposeBlobs(blobs: Record<string, Uint8Array>) {
  (window as any).__blobs = blobs;
  (window as any).__chunk = (name: string, offset: number, length: number): string => {
    const u = blobs[name]!.subarray(offset, offset + length);
    let s = '';
    for (let i = 0; i < u.length; i += CHUNK) s += String.fromCharCode(...u.subarray(i, i + CHUNK));
    return btoa(s);
  };
}
