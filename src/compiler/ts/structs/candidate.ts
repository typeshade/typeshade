import type { HeritageClause, Identifier, TypeElement } from 'typescript/ast';

export type Candidate = {
  readonly name: string;
  readonly nameNode: Identifier;
  readonly members: readonly TypeElement[];
  readonly spelling: 'interface' | 'type';
  readonly generic: boolean;
  readonly heritage: readonly HeritageClause[] | undefined;
};
