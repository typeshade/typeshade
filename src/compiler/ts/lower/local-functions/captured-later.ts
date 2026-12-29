export const capturedLaterSentence = (written: string, name: string): string =>
  `"${written}" reads "${name}", which is not declared yet where "${written}" is called: ` +
  `a let or a const is not there before its declaration, and TypeScript throws. Call ` +
  `"${written}" after "${name}" is declared.`;
