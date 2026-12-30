interface Advice {
  readonly isAfterEffect?: boolean;
  readonly isWithinArm?: boolean;
  readonly method?: string;
  readonly start?: string;
}

const withinArm = (isAfterEffect: boolean, start: string, run: string): string =>
  'Write each choice around it as an "if", from the outside in, ' +
  `${isAfterEffect ? 'with the parts before it in a const each where they run, ' : ''}` +
  `and call the method inside an "if", as in "${start} if (c) { ` +
  `${isAfterEffect ? 'const a = next(); ' : ''}if (d) { ${run} } }".`;

const beforeTheChoice = (isAfterEffect: boolean, start: string, run: string): string =>
  `${isAfterEffect ? 'Take the parts before it in a const each' : 'Declare a variable for its value first'}, ` +
  `and call the method inside an "if", as in "${isAfterEffect ? 'const a = next(); ' : ''}` +
  `${start} if (c) { ${run} }".`;

const advised = ({
  isAfterEffect = false,
  isWithinArm = false,
  method = 'reduce',
  start = '0.',
}: Advice): string =>
  (isWithinArm ? withinArm : beforeTheChoice)(
    isAfterEffect,
    `let r = ${start};`,
    `r = xs.${method}(...);`,
  );

export const mayNotRun = (array: string, effect: string, advice: Advice = {}): string =>
  `A method on ${array} is in a part of an expression that may not run, which is not supported ` +
  `yet where its function has an effect: it ${effect}. ${advised(advice)}`;

export const readsAfterWrite = (array: string, advice: Advice = {}): string =>
  `A method on ${array} is in a part of an expression that may not run, after a part that writes ` +
  `what its function reads, which is not supported yet. ${advised({ isAfterEffect: true, ...advice })}`;

export const SEEN_BY_THE_HOST =
  'logs, calls the host, orders memory, discards or has a cast that can fail';
