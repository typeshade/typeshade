const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u;

export const visible = (text: string): string =>
  [...text].map((c) => (HIDDEN.test(c) ? `\\u{${c.codePointAt(0)!.toString(16)}}` : c)).join('');

export const visibleJson = (json: string): string =>
  json.replace(/(?!\n)[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) =>
    Array.from({ length: c.length }, (_, i) => c.charCodeAt(i))
      .map((unit) => `\\u${unit.toString(16).padStart(4, '0')}`)
      .join(''),
  );
