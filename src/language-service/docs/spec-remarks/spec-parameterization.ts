import {
  ANY_EXTENT,
  ANY_KINDS,
  KIND_OF_NAME,
  isConcreteScalarName,
  scalarShape,
  vecShape,
  type Kind,
  type Kinds,
  type Shape,
} from './shape.js';

const UNCONSTRAINED: readonly Shape[] = [scalarShape(ANY_KINDS), vecShape(ANY_EXTENT, ANY_KINDS)];

const VEC_ITEM = /^vec(N|[234])<(\w+)>$/;
const OPAQUE_ITEM = /^(texture_\w+)(?:<(\w+)>)?$/;

export function parseDefinitions(parameterization: string): ReadonlyMap<string, readonly string[]> {
  const definitions = new Map<string, string[]>();
  for (const line of parameterization.replace(/`/g, '').split('\n')) {
    const m = /^(?:access mode )?(\w+) is (.+)$/.exec(line.trim());
    if (m === null) continue;
    const items = m[2]!
      .replace(/\.$/, '')
      .split(/,\s*(?:or\s+)?|\s+or\s+/)
      .map((item) => item.trim());
    definitions.set(m[1]!, [...(definitions.get(m[1]!) ?? []), ...items]);
  }
  return definitions;
}

export class SpecTypes {
  constructor(private readonly definitions: ReadonlyMap<string, readonly string[]>) {}

  isMetavariable(name: string): boolean {
    return /^[A-Z]\w*$/.test(name) && !name.startsWith('Abstract');
  }

  kindsOf(name: string, seen: ReadonlySet<string> = new Set()): Kinds {
    if (isConcreteScalarName(name)) return new Set<Kind>([KIND_OF_NAME[name]!]);
    if (seen.has(name)) return ANY_KINDS;
    const scalars = this.alternativesOf(name, new Set([...seen, name])).filter(
      (shape) => shape.cls === 'scalar',
    );
    if (scalars.length === 0) return ANY_KINDS;
    return new Set(scalars.flatMap((shape) => [...shape.kinds]));
  }

  alternativesOf(name: string, seen: ReadonlySet<string> = new Set()): readonly Shape[] {
    const items = this.definitions.get(name);
    if (items === undefined || seen.has(name)) return UNCONSTRAINED;
    const out: Shape[] = [];
    for (const item of items) out.push(...this.itemShapes(item, new Set([...seen, name])));
    return out.length === 0 ? UNCONSTRAINED : out;
  }

  private itemShapes(item: string, seen: ReadonlySet<string>): readonly Shape[] {
    if (item === 'scalar') return [scalarShape(ANY_KINDS)];
    if (item === 'vector') return [vecShape(ANY_EXTENT, ANY_KINDS)];
    if (isConcreteScalarName(item)) return [scalarShape(this.kindsOf(item))];
    const vec = VEC_ITEM.exec(item);
    if (vec !== null)
      return [vecShape(vec[1] === 'N' ? ANY_EXTENT : vec[1]!, this.kindsOf(vec[2]!, seen))];
    const opaque = OPAQUE_ITEM.exec(item);
    if (opaque !== null)
      return [
        {
          cls: `texture:${opaque[1]!}`,
          extent: '',
          kinds: opaque[2] === undefined ? ANY_KINDS : this.kindsOf(opaque[2], seen),
        },
      ];
    if (this.definitions.has(item) && !seen.has(item)) return this.alternativesOf(item, seen);
    return [];
  }

  shapesOfType(type: string): readonly Shape[] {
    if (this.isMetavariable(type)) return this.alternativesOf(type);
    if (isConcreteScalarName(type)) return [scalarShape(this.kindsOf(type))];
    const vec = VEC_ITEM.exec(type);
    if (vec !== null)
      return [vecShape(vec[1] === 'N' ? ANY_EXTENT : vec[1]!, this.kindsOf(vec[2]!))];
    const mat = /^mat(\w)x(\w)<(\w+)>$/.exec(type);
    if (mat !== null)
      return [{ cls: 'mat', extent: `${mat[1]!}x${mat[2]!}`, kinds: this.kindsOf(mat[3]!) }];
    const atomic = /^ptr<\s*\w+\s*,\s*atomic<(.+)>\s*,\s*\w+\s*>$/.exec(type);
    if (atomic !== null) {
      const element = atomic[1]!;
      if (VEC_ITEM.test(element) || /^vec[234]</.test(element))
        return [{ cls: `atomic:${element}`, extent: '', kinds: ANY_KINDS }];
      return [{ cls: 'atomic', extent: '', kinds: this.kindsOf(element) }];
    }
    if (/^ptr<\s*\w+\s*,\s*array<.+>\s*,\s*\w+\s*>$/.test(type))
      return [{ cls: 'runtimeArray', extent: '', kinds: ANY_KINDS }];
    const opaque = OPAQUE_ITEM.exec(type);
    if (opaque !== null)
      return [
        {
          cls: `texture:${opaque[1]!}`,
          extent: '',
          kinds: opaque[2] === undefined ? ANY_KINDS : this.kindsOf(opaque[2]),
        },
      ];
    if (/^sampler\w*$/.test(type)) return [{ cls: type, extent: '', kinds: ANY_KINDS }];
    return [{ cls: `opaque:${type}`, extent: '', kinds: ANY_KINDS }];
  }
}
