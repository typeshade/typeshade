import { fileURLToPath } from 'node:url';
import type { McpServer } from '@modelcontextprotocol/server';
import type { Workspace } from '../../../src/mcp/workspace.js';

const ROOTS_TIMEOUT_MS = 2000;

export function followClientRoots(server: McpServer, workspace: Workspace): Promise<void> {
  const adopt = async (): Promise<void> => {
    if (server.server.getClientCapabilities()?.roots === undefined) return;
    try {
      const { roots } = await server.server.listRoots(undefined, { timeout: ROOTS_TIMEOUT_MS });
      workspace.adopt(
        roots.filter((root) => root.uri.startsWith('file:')).map((root) => fileURLToPath(root.uri)),
      );
    } catch {}
  };
  let settle: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const timer = setTimeout(settle, ROOTS_TIMEOUT_MS);
  timer.unref();
  server.server.oninitialized = () => {
    void adopt().finally(() => {
      clearTimeout(timer);
      settle();
    });
  };
  server.server.setNotificationHandler('notifications/roots/list_changed', () => adopt());
  return ready;
}
