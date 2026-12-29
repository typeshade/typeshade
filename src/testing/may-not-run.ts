export const mayNotRun = (array: string, effect: string): string =>
  `A method on ${array} is in a part of an expression that may not run, which is not supported ` +
  `yet where its function has an effect: it ${effect}. Declare a variable for its value first, ` +
  'and call the method inside an "if", as in "let r = 0.; if (c) { r = xs.reduce(...); }".';

export const SEEN_BY_THE_HOST =
  'logs, calls the host, orders memory, discards or has a cast that can fail';
