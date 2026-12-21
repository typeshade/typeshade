// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { ALL_PLACES, TEXT_C1, otherValue } from '../../../../testing/options-object-fixtures.js';

const places = ALL_PLACES.map((p) => [p.name, p] as const);

describe('an interface or a class that extends another gives the options of the chain (Rule 6.6)', () => {
  it.each(places)('%s: the chain emits the module of the options in place', (_name, place) => {
    const { key, value } = place;
    const member = `${key}: ${value}`;
    const inPlace = bothTake(place.source('', `{ ${member} }`)).result.wgsl;
    const chains = [
      `interface A { ${member} }\ninterface B extends A {}`,
      `interface A { ${member} }\ninterface B extends A {}\ninterface C extends B {}`,
      `interface A { ${member} }\ninterface B extends A { ${member} }`,
      `class A { ${member}${place.name.includes('field') ? '' : ' = ' + value}; }\nclass B extends A {}`,
    ];
    for (const chain of chains) {
      const name = chain.includes('interface C') ? 'C' : 'B';
      expect(bothTake(place.source(chain, name)).result.wgsl).toBe(inPlace);
    }
  });

  it.each(places)('%s: a derived type with another value is refused', (_name, place) => {
    const { key, value } = place;
    const other = otherValue(place);
    const aliases = `interface A { ${key}: ${value} }\ninterface B extends A { ${key}: ${other} }`;
    const halves = bothHalves(place.source(aliases, 'B'));
    const text = `typeshade TS8028: ${TEXT_C1('B', key, value, other)}`;
    expect(halves.compiler).toEqual([text]);
    expect(halves.editor).toContain(text);
  });
});
