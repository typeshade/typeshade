const PROTO_KEY_IN_JSON = /(?<=[{,])"__proto__":/g;

export const quoted = (text: string): string => JSON.stringify(text);

export const objectKey = (name: string): string =>
  name === '__proto__' ? '["__proto__"]' : quoted(name);

export const jsonLiteral = (value: unknown): string =>
  JSON.stringify(value).replace(PROTO_KEY_IN_JSON, '["__proto__"]:');
