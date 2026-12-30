interface Advised {
  readonly method?: string;
  readonly start?: string;
}

const advised = ({ method = 'reduce', start = '0.' }: Advised): string =>
  'Write the expression as statements in the order in which it runs: each part before the ' +
  'method in a const, each choice around a part as an "if", and the method inside its "if", ' +
  `as in "const a = next(); let r = ${start}; if (c) { r = xs.${method}(...); }".`;

export const mayNotRun = (array: string, effect: string, advice: Advised = {}): string =>
  `A method on ${array} is in a part of an expression that may not run, which is not supported ` +
  `yet where its function has an effect: it ${effect}. ${advised(advice)}`;

export const readsAfterWrite = (array: string, advice: Advised = {}): string =>
  `A method on ${array} is in a part of an expression that may not run, after a part that writes ` +
  `what its function reads, which is not supported yet. ${advised(advice)}`;

export const SEEN_BY_THE_HOST =
  'logs, calls the host, orders memory, discards or has a cast that can fail';
