import { describe, expect, it } from 'bun:test';
import { recordOf } from '../../testing/explained.js';
import { randomFrom } from '../../testing/random-arms.js';
import { explainText } from './text.js';

const HEAD = `class Tone { k: f32 = 2.;
  of(x: f32): f32 { return x > this.k ? sin(x) : exp(x) ; }
  at(x: f32): f32 { if (x > this.k) { return sin(x) ; } else if (x > 1.) { return cos(x) ; } else if (x > .5) { return exp(x) ; } return x ; } }
class Warm extends Tone { of(x: f32): f32 { return x > 3. ? cos(x) : x * 2. ; } }
class Cold extends Tone { }
function twice( f: (x: f32)~=> f32, x: f32 ): f32 { return f(x) + f(x + 1.) ; }
function pick<T>( c: bool, p: T, q: T ): T { if (c && u.k * 2. > 1.) { return p ; } return q ; }
function kept( x: f32, k?: f32 ): f32 { return ( k ?? sin(x) ) + ( k ?? cos(x) ) ; }
`;

const FORMS = [
  'if (a > 1.) { a = sin(a) ; }',
  'if (a > 1.) { a = sin(a) ; } if (a > 2.) { a = cos(a) ; } else { a = exp(a) ; }',
  'if (a > 1.) { a = sin(a) ; } else if (a > 2.) { a = cos(a) ; } else if (a > 3.) { a = exp(a) ; } else { a = 1. ; }',
  'if (a > 1.) { a = sin(a) ; } else { if (a > 2.) { a = cos(a) ; } else { a = exp(a) ; } }',
  'switch (u.n) { case 1: a = sin(a) ; break ; case 2: a = cos(a) ; break ; case 3: case 4: a = exp(a) ; break ; default: a = 2. * a ; }',
  'switch (u.n) { case 1: a = sin(a) ; break ; case 2: { a = u.k > 1. ? cos(a) : a ; break ; } }',
  'a = a > 1. ? sin(a) : a > 2. ? cos(a) : a > 3. ? exp(a) : a * 2. ;',
  'a = a > 1. ? a > 2. ? cos(a) : sin(a) : exp(a) ;',
  'a = twice( (x)~=> x > 1. ? sin(x) : x , a ) + twice( (x)~=> x > 2. ? cos(x) : x , a ) ;',
  'a = twice( (x)~=> { if (x > 1.) { return sin(x) ; } return x ; } , a ) + twice( (x)~=> { if (x > 2.) { return cos(x) ; } return x ; } , a ) ;',
  'a = kept( a ) + kept( a, 2. ) ;',
  'a = pick( a > 1., sin(a), cos(a) ) ; const v = pick( a > 2., vec2(a), vec2(1.) ) ; a = a + v.x ;',
  'a = new Tone().of( a ) + new Warm().at( a ) + new Cold().at( a ) ;',
  'for (let i = 0 ; i < 3 ; i++) { if (a > f32(i)) { a = sin(a) ; continue ; } if (a < 0.) { break ; } a = cos(a) ; }',
];

function laidOut(random: () => number): string {
  const lineBreaks = random() ** 3;
  const body = Array.from({ length: 3 }, () => FORMS[Math.floor(random() * FORMS.length)]!)
    .map((form) => `{ ${form} }`)
    .join(' ');
  const text = `class U { n: i32; k: f32; } declare~const~u: uniform<U>; ${HEAD}
@fragment export function fs(): vec4 { let a = u.k * 2. ; ${body} return vec4(a) ; }`;
  const words = text.split(/(?<!return)\s+/);
  const joined = words.map((w) => w + (random() < lineBreaks ? '\n' : ' ')).join('');
  return `"use typeshade";\n${joined.replaceAll('~', ' ')}`;
}

const labelsIn = (source: string): readonly string[] => {
  const [, table] = explainText(recordOf(source), Infinity).split('one run, by branch');
  return table!
    .split('\n\n')[0]!
    .split('\n')
    .filter((row) => row.startsWith('  line '))
    .map((row) => row.replace(/\s+\S+\s+\S+$/, ''));
};

describe('the words of a row by branch (rule 9 of change 0230)', () => {
  it('differ from those of each other row of the table, in every layout', () => {
    const random = randomFrom(230);
    let rows = 0;
    let columns = 0;
    for (let i = 0; i < 80; i++) {
      const source = laidOut(random);
      const labels = labelsIn(source);
      const repeated = labels.filter((label, at) => labels.indexOf(label) !== at);
      expect(repeated, source).toEqual([]);
      rows += labels.length;
      columns += labels.filter((label) => /^ {2}line \d+:\d+ /.test(label)).length;
    }
    expect(rows).toBeGreaterThan(700);
    expect(columns).toBeGreaterThan(150);
    expect(rows - columns).toBeGreaterThan(150);
  });

  it.each([
    [
      'two cases on one line',
      'switch (u.n) { case 1: a = sin(a); break; case 2: a = cos(a); break;\n default: a = 1.; }',
      ['line 8:18  case     fs', 'line 8:45  case     fs', 'line 9     default  fs'],
    ],
    [
      'two else-ifs on one line',
      'if (a > 1.) { a = sin(a); }\nelse if (a > 2.) { a = cos(a); } else if (a > 3.) { a = exp(a); }',
      [
        'line 8     if            fs',
        'line 9:1   else if       fs',
        'line 9:34  else if       fs',
        'line 8     if not taken  fs',
      ],
    ],
    [
      'a chained ?: over two lines',
      'a = a > 1. ? sin(a)\n : a > 2. ? cos(a) : exp(a);',
      ['line 8     ?  fs', 'line 9:2   :  fs', 'line 9     ?  fs', 'line 9:20  :  fs'],
    ],
    [
      'two arrow functions on one line',
      'a = twice((x) => x > 1. ? sin(x) : x, a) + twice((x) => x > 2. ? cos(x) : x, a);',
      [
        'line 8:27  ?  (arrow function, line 8)',
        'line 8:36  :  (arrow function, line 8)',
        'line 8:66  ?  (arrow function, line 8)',
        'line 8:75  :  (arrow function, line 8)',
      ],
    ],
  ])('have the column where the line, the arm and the function repeat: %s', (_, body, wanted) => {
    const labels = labelsIn(`"use typeshade";
class U { n: i32; k: f32; }
declare const u: uniform<U>;
function twice(f: (x: f32) => f32, x: f32): f32 { return f(x) + f(x + 1.); }
@fragment
export function fs(): vec4 {
  let a = u.k;
  ${body}
  return vec4(a);
}
`);
    expect(labels.map((l) => l.trim().replace(/([?:])  +/, '$1  '))).toEqual(wanted);
  });
});
