// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';
import {
  ALL_PLACES,
  LOCATION_PLACES,
  POSITION_PLACES,
  TEXT_C1,
  TEXT_K,
  TEXT_U,
  TEXT_X,
  otherValue,
  type OptionPlace,
} from '../../../../testing/options-object-fixtures.js';

describe('an unknown key is refused with the text K, in a named type and in place (Rule 6.6, OD-13)', () => {
  it.each(ALL_PLACES.map((p) => [p.name, p] as const))('%s: a named type', (_name, place) => {
    const { key, value } = place;
    bothRefuse(
      place.source(`type O = { ${key}: ${value}, color: 1 };`, 'O'),
      'TS8028',
      TEXT_K('O', 'color'),
    );
  });

  it.each(ALL_PLACES.map((p) => [p.name, p] as const))('%s: in place', (_name, place) => {
    const options = `{ ${place.key}: ${place.value}, color: 1 }`;
    bothRefuse(place.source('', options), 'TS8028', TEXT_K(options, 'color'));
  });

  it.each(ALL_PLACES.map((p) => [p.name, p] as const))(
    '%s: an interface and a class name the key',
    (_name, place) => {
      const { key, value } = place;
      bothRefuse(
        place.source(`interface O { ${key}: ${value}; size: 2 }`, 'O'),
        'TS8028',
        TEXT_K('O', 'size'),
      );
      bothRefuse(
        place.source(`class O { ${key}: ${value}; size: 2; }`, 'O'),
        'TS8028',
        TEXT_K('O', 'size'),
      );
    },
  );

  it('a key that only a named intersection holds is named', () => {
    const [place] = LOCATION_PLACES;
    bothRefuse(
      place!.source('type A = { interpolate: "flat" };\ntype B = { color: 1 };', 'A & B'),
      'TS8028',
      TEXT_K('A & B', 'color'),
    );
  });
});

describe('a union of option types is refused with the text U (Rule 6.6, OD-13)', () => {
  it.each(ALL_PLACES.map((p) => [p.name, p] as const))('%s: an alias', (_name, place) => {
    const { key, value } = place;
    const alias = `type O = { ${key}: ${value} } | { ${key}: ${otherValue(place)} };`;
    bothRefuse(place.source(alias, 'O'), 'TS8028', TEXT_U('O'));
  });

  it.each(ALL_PLACES.map((p) => [p.name, p] as const))('%s: in place', (_name, place) => {
    const { key, value } = place;
    const options = `{ ${key}: ${value} } | { ${key}: ${otherValue(place)} }`;
    bothRefuse(place.source('', options), 'TS8028', TEXT_U(options));
  });
});

describe('an intersection with two values of one option is refused with the text C1 (Rule 6.6, OD-13)', () => {
  const places = (list: readonly OptionPlace[]) => list.map((p) => [p.name, p] as const);
  const conflict = (place: OptionPlace, written: string, aliases: string): void => {
    bothRefuse(
      place.source(aliases, written),
      'TS8028',
      TEXT_C1(written, place.key, place.value, otherValue(place)),
    );
  };

  it.each(places([...LOCATION_PLACES, ...POSITION_PLACES.slice(1)]))(
    '%s: an alias intersection',
    (_name, place) => {
      const aliases = `type A = { ${place.key}: ${place.value} };\ntype B = { ${place.key}: ${otherValue(place)} };`;
      conflict(place, 'A & B', aliases);
    },
  );

  it.each(places([...LOCATION_PLACES, ...POSITION_PLACES.slice(1)]))(
    '%s: in place',
    (_name, place) => {
      const written = `{ ${place.key}: ${place.value} } & { ${place.key}: ${otherValue(place)} }`;
      conflict(place, written, '');
    },
  );

  it('a vertex position result keeps the TypeScript line of the ambient type that reads never', () => {
    const [place] = POSITION_PLACES;
    const written = '{ invariant: true } & { invariant: false }';
    const halves = bothHalves(place!.source('', written));
    const text = `typeshade TS8028: ${TEXT_C1(written, 'invariant', 'true', 'false')}`;
    expect(halves.compiler).toEqual([text]);
    expect(halves.editor[0]).toBe(text);
    expect(halves.editor[1]).toMatch(
      /^typescript 2322: Type 'vec4' is not assignable to type 'never'/,
    );
    expect(halves.editor).toHaveLength(2);
  });
});

describe('a form that is not supported yet is refused with the text X (Rule 6.6, OD-9)', () => {
  const x = (place: OptionPlace, aliases: string, options: string): void => {
    bothRefuse(place.source(aliases, options), 'TS8028', TEXT_X(options));
  };

  it.each(ALL_PLACES.map((p) => [p.name, p] as const))(
    '%s: Readonly and Partial',
    (_name, place) => {
      const alias = `type O = { ${place.key}: ${place.value} };`;
      x(place, alias, 'Readonly<O>');
      x(place, alias, 'Partial<O>');
      x(place, '', `Readonly<{ ${place.key}: ${place.value} }>`);
    },
  );

  it.each(ALL_PLACES.map((p) => [p.name, p] as const))(
    '%s: a class with a method or a constructor',
    (_name, place) => {
      const { key, value } = place;
      x(place, `class O { ${key}: ${value}; f(): void {} }`, 'O');
      x(place, `class O { ${key}: ${value}; constructor() {} }`, 'O');
    },
  );

  it.each(LOCATION_PLACES.map((p) => [p.name, p] as const))(
    '%s: a conditional type, an indexed access and a mapped type',
    (_name, place) => {
      x(place, 'type O = true extends true ? { interpolate: "flat" } : {};', 'O');
      x(place, 'type K = { v: { interpolate: "flat" } };\ntype O = K["v"];', 'O');
      x(place, 'type O = { [K in "interpolate"]: "flat" };', 'O');
    },
  );

  it('a typeof query is the text X beside the TS8022 of its const declaration', () => {
    const [place] = LOCATION_PLACES;
    const source = place!.source('const o = { interpolate: "flat" } as const;', 'typeof o');
    const halves = bothHalves(source);
    const want = [
      'typeshade TS8022: Object literal { interpolate } does not match a known struct.',
      `typeshade TS8028: ${TEXT_X('typeof o')}`,
    ];
    expect(halves.compiler).toEqual(want);
    expect(halves.editor).toEqual(want);
  });

  it.each(LOCATION_PLACES.map((p) => [p.name, p] as const))(
    '%s: a type that is no object is the text X',
    (_name, place) => {
      x(place, '', 'true');
    },
  );
});

describe('a name that nothing declares keeps the sentence of a value place (Rule 6.6)', () => {
  it.each(LOCATION_PLACES.map((p) => [p.name, p] as const))('%s', (_name, place) => {
    bothRefuse(
      place.source('', 'Foo'),
      'TS8002',
      'Unknown type "Foo". Declare it in this file, or import it from another shader module.',
    );
  });
});
