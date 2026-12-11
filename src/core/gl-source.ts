export type GlTexts = Readonly<Record<string, string>>;

export interface GlSource {
  readonly load: () => Promise<GlTexts>;
  readonly key: string;
}

export type GlText = string | GlSource;

const loaded = new WeakMap<GlSource, string>();

export async function loadGlsl(text: GlText): Promise<void> {
  if (typeof text === 'string' || loaded.has(text)) return;
  const source = (await text.load())[text.key];
  if (source === undefined)
    throw new Error(`the GLSL module of this program holds no text named "${text.key}"`);
  loaded.set(text, source);
}

export function glslOf(text: GlText): string {
  if (typeof text === 'string') return text;
  const source = loaded.get(text);
  if (source === undefined) throw new Error('the GLSL of this program is not loaded yet');
  return source;
}
