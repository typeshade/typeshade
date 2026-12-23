import type { FormCatalog } from './form-types/index.js';

export type DocTexts = Readonly<Record<string, string>>;

export interface DocCatalog {
  readonly attributes: DocTexts;
  readonly attributeTypes: DocTexts;
  readonly builtinValues: DocTexts;
  readonly constants: DocTexts;
  readonly forms: FormCatalog;
  readonly functions: DocTexts;
  readonly mathMembers: DocTexts;
  readonly types: DocTexts;
}
