// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).

const PATTERN =
  /^(?:[a-z]|[xyzw]{2,4}|[rgba]{2,4}|[stpq]{2,4}|m\d+|_v\d+|_fp64\w*|df64_\w*|DF64\w*)$/u;

const WORDS: ReadonlySet<string> = new Set(
  (
    'defined location std140 ' +
    'hi lo by bits angle quarters mask ' +
    'value present tag old_value exchanged ' +
    'nwg misc lens vi'
  ).split(' '),
);

export const rewritesGlslAsMacro = (name: string): boolean => PATTERN.test(name) || WORDS.has(name);
