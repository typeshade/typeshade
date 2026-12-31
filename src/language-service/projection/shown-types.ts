import { isReadBySpelling } from '../../compiler/ts/type-map/hiding-declarations.js';
import { LIBRARY_SCOPE } from '../../compiler/ts/type-map/library-scope.js';
import { withoutMarks } from './hidden-members.js';
import { withWrittenLengths } from './length-names.js';

const SCOPED = new RegExp(`\\b${LIBRARY_SCOPE}\\.(\\w+)`, 'g');
const OF_FILE = /\bimport\("[^"]*"\)\.(\w+)/g;

export const marked = (name: string): string => `builtin ${name}`;

function withFileTypes(text: string): string {
  const declared = new Set(
    [...text.matchAll(OF_FILE)].map((m) => m[1]!).filter((name) => isReadBySpelling(name)),
  );
  if (declared.size === 0) return text;
  return text.replace(
    /\bimport\("[^"]*"\)\.(\w+)|'(\w+)'/g,
    (whole, ofFile?: string, bare?: string) => {
      if (ofFile !== undefined) return declared.has(ofFile) ? ofFile : whole;
      return bare !== undefined && declared.has(bare) ? `'${marked(bare)}'` : whole;
    },
  );
}

const withLibraryTypes = (text: string): string =>
  text.replace(SCOPED, (whole, name: string) => (isReadBySpelling(name) ? marked(name) : whole));

export const withShownTypes = (text: string): string =>
  withLibraryTypes(withFileTypes(withoutMarks(text)));

export const asShown = (text: string): string =>
  withLibraryTypes(withWrittenLengths(withoutMarks(text)));
