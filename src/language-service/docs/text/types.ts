export type DocTexts = Readonly<Record<string, string>>;

export interface DocCatalog {
  readonly attributes: DocTexts;
  readonly attributeTypes: DocTexts;
  readonly builtinValues: DocTexts;
  readonly constants: DocTexts;
  readonly functions: DocTexts;
  readonly mathMembers: DocTexts;
  readonly types: DocTexts;
}
