import { ToolError } from '../errors.js';

export function notStarted(problems: readonly string[]): ToolError {
  return new ToolError(`The run did not start:\n- ${problems.join('\n- ')}`);
}
