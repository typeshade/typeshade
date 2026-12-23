const DEFINED_BY_ITSELF = ' is defined in terms of itself ';

export const circularAliasSentence = (chain: readonly string[]): string =>
  `Type alias "${chain[0]!}"${DEFINED_BY_ITSELF}(${chain.join(' -> ')}), so it names no type.`;

export const isCircularAliasSentence = (message: string): boolean =>
  message.includes(DEFINED_BY_ITSELF);
