import type { AtomicTexts, ExtensionTexts } from './atomic-extension.js';
import type { ConstructorTexts } from './constructor.js';
import type { MathTexts, PackingTexts } from './math-packing.js';
import type { SpecificationBuiltinTexts } from './specification-builtin.js';
import type { SubgroupTexts, TextureTexts } from './subgroup-texture.js';

export interface FallbackTexts {
  typeParameter(
    parameter: string | undefined,
    admitted: readonly string[] | undefined,
    initial: string | undefined,
  ): string;
  argument(name: string): string;
  result(type: string | undefined): string;
}

export interface FormCatalog {
  specificationName(text: string, name: string): string;
  readonly fallback: FallbackTexts;
  readonly atomic: AtomicTexts;
  readonly constructors: ConstructorTexts;
  readonly extension: ExtensionTexts;
  readonly math: MathTexts;
  readonly packing: PackingTexts;
  readonly specificationBuiltin: SpecificationBuiltinTexts;
  readonly subgroup: SubgroupTexts;
  readonly texture: TextureTexts;
}
