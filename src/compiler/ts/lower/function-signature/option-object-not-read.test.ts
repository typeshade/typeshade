// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import {
  LOCATION_PLACES,
  POSITION_PLACES,
  TEXT_N,
  TEXT_X,
  type OptionPlace,
} from '../../../../testing/options-object-fixtures.js';

const named = (list: readonly OptionPlace[]) => list.map((p) => [p.name, p] as const);

const WHERE_OPTIONS_ARE_READ = [...LOCATION_PLACES, POSITION_PLACES[1]!];

describe('a form that could hold options and is not read is the text X in every place (Rule 6.6, OD-13)', () => {
  const alias = (place: OptionPlace) => `type O = { ${place.key}: ${place.value} };`;
  const forms = (place: OptionPlace): readonly (readonly [string, string])[] => [
    [alias(place), 'NonNullable<O>'],
    [alias(place), 'Required<O>'],
    [alias(place), 'Exclude<O, 1>'],
    [`type K = "${place.key}";\n${alias(place)}`, 'Pick<O, K>'],
    ['', `Record<"${place.key}", ${place.value}>`],
    ['', 'Map<string, number>'],
    ['function f() { return 1; }', 'ReturnType<typeof f>'],
  ];

  it.each(named(WHERE_OPTIONS_ARE_READ))('%s', (_name, place) => {
    for (const [aliases, options] of forms(place)) {
      bothRefuse(place.source(aliases, options), 'TS8028', TEXT_X(options));
    }
  });
});

describe('a type that is no object type is the text N in every place (Rule 6.6, OD-13)', () => {
  const written = [
    'true',
    'string',
    '3',
    'any',
    'never',
    'null',
    'void',
    'undefined',
    'number[]',
    '[1, 2]',
    'vec4',
  ];

  it.each(named(LOCATION_PLACES))('%s', (_name, place) => {
    for (const options of written) {
      bothRefuse(place.source('', options), 'TS8028', TEXT_N(options));
    }
  });

  it.each(named(LOCATION_PLACES))(
    '%s: an enum, an alias of a value, an intersection with a vector',
    (_name, place) => {
      bothRefuse(place.source('enum E { A }', 'E'), 'TS8028', TEXT_N('E'));
      bothRefuse(place.source('type O = true;', 'O'), 'TS8028', TEXT_N('O'));
      const options = `{ ${place.key}: ${place.value} } & vec4`;
      bothRefuse(place.source('', options), 'TS8028', TEXT_N(options));
    },
  );
});

describe('a member that is not a plain option property is the text X (Rule 6.6, OD-13)', () => {
  it.each(named(WHERE_OPTIONS_ARE_READ))('%s: a method named like an option', (_name, place) => {
    const options = 'O';
    bothRefuse(
      place.source(`type O = { ${place.key}(): ${place.value} };`, options),
      'TS8028',
      TEXT_X(options),
    );
  });

  it.each(named(WHERE_OPTIONS_ARE_READ))('%s: a private member', (_name, place) => {
    bothRefuse(
      place.source(`class O { private ${place.key}: ${place.value} = ${place.value}; }`, 'O'),
      'TS8028',
      TEXT_X('O'),
    );
  });
});

describe('a class chain that holds only options emits no struct (Rule 6.9, issue 2015)', () => {
  const classes = (place: OptionPlace) =>
    `class A { ${place.key}: ${place.value} = ${place.value} }\n` +
    'class O extends A { invariant: false = false }';

  it.each(named(LOCATION_PLACES))('%s', (_name, place) => {
    const halves = bothTake(place.source(classes(place), 'O'));
    expect(halves.result.wgsl).toContain(place.attribute);
    expect(halves.result.wgsl).not.toMatch(/struct (A|O)\b/);
  });

  it.each(named(LOCATION_PLACES))(
    '%s: the base stays a struct when a value uses it',
    (_name, place) => {
      const halves = bothTake(place.source(`${classes(place)}\nclass U { a: A }`, 'O'));
      expect(halves.result.wgsl).toContain(place.attribute);
      expect(halves.result.wgsl).toMatch(/struct A\b/);
      expect(halves.result.wgsl).not.toMatch(/struct O\b/);
    },
  );
});

describe('the position places read the same forms (Rule 6.6)', () => {
  it.each(named(POSITION_PLACES))('%s: Record is the text X', (_name, place) => {
    const options = 'Record<"invariant", true>';
    bothRefuse(place.source('', options), 'TS8028', TEXT_X(options));
  });
});
