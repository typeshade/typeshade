import type { ToolContext } from './context.js';

export function docs(context: ToolContext, input: { name?: string }): string {
  return input.name === undefined || input.name.trim() === ''
    ? context.vocabulary().index()
    : context.vocabulary().lookup(input.name);
}
