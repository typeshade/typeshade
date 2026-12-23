import { DiskDocuments } from '../documents.js';
import { Vocabulary } from '../vocabulary.js';
import type { Workspace } from '../workspace.js';

export interface ToolContext {
  readonly workspace: Workspace;
  readonly documents: DiskDocuments;
  readonly vocabulary: () => Vocabulary;
}

export function createContext(workspace: Workspace): ToolContext {
  let vocabulary: Vocabulary | undefined;
  return {
    workspace,
    documents: new DiskDocuments(workspace),
    vocabulary: () => (vocabulary ??= new Vocabulary()),
  };
}
