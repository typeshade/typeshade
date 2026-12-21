export function renderJSDoc(text: string): string {
  if (text.includes('*/'))
    throw new Error(`JSDoc text contains '*/' which is not allowed: ${text}`);
  const singleLine = `/** ${text} */`;
  if (singleLine.length <= 100) return singleLine;
  const lines = text.split('\n');
  return `/**\n${lines.map((line) => ` * ${line}`).join('\n')}\n */`;
}
