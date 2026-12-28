import { isTypeshadeSource } from '../../compiler/ts/source-file.js';
import type { Workspace } from '../workspace.js';

export function shadersUnder(
  workspace: Workspace,
  directory: string,
): { paths: string[]; truncated: boolean } {
  const { files, truncated } = workspace.listTypeScriptFiles(directory);
  const paths = files.filter((file) => {
    const text = workspace.read(file);
    return text !== undefined && text.includes('use typeshade') && isTypeshadeSource(text);
  });
  return { paths, truncated };
}

export function notAShader(display: string): string {
  return (
    `${display} has no "use typeshade" directive, so it is ordinary TypeScript and TypeShade ` +
    'does not compile it. A shader file starts with the line "use typeshade".'
  );
}
