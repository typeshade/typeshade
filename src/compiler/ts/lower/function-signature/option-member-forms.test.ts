// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import {
  ALL_PLACES,
  TEXT_X,
  type OptionPlace,
} from '../../../../testing/options-object-fixtures.js';

const places = ALL_PLACES.map((p) => [p.name, p] as const);

const TEXT_T = (written: string, key: string): string =>
  `"${written}" gives ${key} twice, and one option has one member. Write the option once.`;

function refusedTwice(place: OptionPlace, aliases: string, options: string): void {
  const halves = bothHalves(place.source(aliases, options));
  const text = `typeshade TS8028: ${TEXT_T(options, place.key)}`;
  expect(halves.compiler).toEqual([text]);
  expect(halves.editor).toContain(text);
  const others = halves.editor.filter((line) => line !== text);
  expect(others.length).toBeGreaterThan(0);
  expect(others.some((line) => line.startsWith('typescript 2300:'))).toBe(true);
}

function refusedAs(place: OptionPlace, aliases: string, options: string, text: string): void {
  const halves = bothHalves(place.source(aliases, options));
  const line = `typeshade TS8028: ${text}`;
  expect(halves.compiler).toEqual([line]);
  expect(halves.editor).toContain(line);
  expect(halves.editor.filter((l) => l.startsWith('typeshade'))).toEqual([line]);
}

describe('an option written as a method or a computed key is refused (Rule 6.6, OD-13)', () => {
  it.each(places)('%s: a method', (_name, place) => {
    const { key, value } = place;
    const method = `{ ${key}(): ${value} }`;
    refusedAs(place, '', method, TEXT_X(method));
    refusedAs(place, `interface O { ${key}(): ${value} }`, 'O', TEXT_X('O'));
  });

  it.each(places)('%s: a computed key', (_name, place) => {
    const { key, value } = place;
    const computed = `{ ["${key}"]: ${value} }`;
    refusedAs(place, '', computed, TEXT_X(computed));
    refusedAs(place, `type O = { ["${key}"]: ${value} };`, 'O', TEXT_X('O'));
  });
});

describe('an option written twice in one declaration is refused with the text T (Rule 6.6, OD-13)', () => {
  it.each(places)('%s: in place', (_name, place) => {
    const { key, value } = place;
    refusedTwice(place, '', `{ ${key}: ${value}, ${key}: ${value} }`);
    refusedTwice(place, '', `{ ${key}: ${value}, "${key}": ${value} }`);
  });

  it.each(places)('%s: an alias, an interface and a class', (_name, place) => {
    const { key, value } = place;
    refusedTwice(place, `type O = { ${key}: ${value}; ${key}: ${value} };`, 'O');
    refusedTwice(place, `interface O { ${key}: ${value}; ${key}: ${value} }`, 'O');
    refusedTwice(place, `class O { ${key}: ${value}; ${key}: ${value}; }`, 'O');
  });

  it.each(places)('%s: an optional member and a required one', (_name, place) => {
    const { key, value } = place;
    refusedTwice(place, '', `{ ${key}?: ${value}, ${key}: ${value} }`);
  });
});

describe('a plain member of an option stays read (Rule 6.6)', () => {
  it.each(places)('%s: a property, an optional property, a quoted name', (_name, place) => {
    const { key, value } = place;
    bothTake(place.source('', `{ ${key}: ${value} }`));
    bothTake(place.source('', `{ ${key}?: ${value} }`));
    bothTake(place.source('', `{ "${key}": ${value} }`));
    bothTake(place.source('', `{ readonly ${key}: ${value} }`));
  });

  it.each(places)('%s: the same option in two parts of an intersection', (_name, place) => {
    const { key, value } = place;
    const aliases = `type A = { ${key}: ${value} };\ntype B = { ${key}: ${value} };`;
    bothTake(place.source(aliases, 'A & B'));
  });

  it.each(places)('%s: one declaration reached by two paths', (_name, place) => {
    const { key, value } = place;
    const member = `${key}: ${value}`;
    const type = `type A = { ${member} };`;
    bothTake(place.source(type, 'A & A'));
    bothTake(place.source(`interface A { ${member} }`, 'A & A'));
    bothTake(place.source(`interface A { ${member} }\ninterface B extends A {}`, 'A & B'));
    bothTake(place.source(`${type}\ntype B = A & {};`, 'A & B'));
    bothTake(place.source(`${type}\ntype C = {};`, 'A & (A & C)'));
    bothTake(place.source(`type G<T> = { ${key}: T };`, `G<${value}> & G<${value}>`));
  });
});
