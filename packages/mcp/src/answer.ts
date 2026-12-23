import { ToolError } from '../../../src/mcp/errors.js';

interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export async function answer(
  ready: Promise<void>,
  run: () => string | Promise<string>,
): Promise<ToolResult> {
  await ready;
  try {
    return { content: [{ type: 'text', text: await run() }] };
  } catch (error) {
    const text =
      error instanceof ToolError
        ? error.message
        : `Internal error in the TypeShade MCP server (not a problem with your shader): ${
            error instanceof Error ? (error.stack ?? error.message) : String(error)
          }`;
    return { content: [{ type: 'text', text }], isError: true };
  }
}
