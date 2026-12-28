import * as z from 'zod';

export const position = {
  file: z.string().describe('Path of a "use typeshade" file, relative to the workspace root.'),
  line: z.number().int().min(1).describe('1-based line number.'),
  symbol: z
    .string()
    .optional()
    .describe('The identifier to point at on that line. Easier than counting columns.'),
  column: z.number().int().min(1).optional().describe('1-based column, instead of `symbol`.'),
};

export const source = {
  file: z
    .string()
    .optional()
    .describe('Path of a "use typeshade" file, relative to the workspace root.'),
  source: z
    .string()
    .optional()
    .describe('Shader source text, starting with "use typeshade", to use instead of a file.'),
};

export const readOnly = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;
