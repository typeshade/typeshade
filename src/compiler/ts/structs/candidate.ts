import type { ts } from '../api/index.js';

export type Candidate = {
  readonly name: string;
  readonly nameNode: ts.Identifier;
  readonly members: readonly ts.TypeElement[];
  readonly spelling: 'interface' | 'type';
  readonly generic: boolean;
  readonly heritage: readonly ts.HeritageClause[] | undefined;
};
