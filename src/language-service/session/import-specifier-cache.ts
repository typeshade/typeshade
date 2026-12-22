import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { importSpecifiersOf } from '../service/import-specifiers.js';

const LIMIT = 256;

export class ImportSpecifierCache {
  private readonly byText = new Map<string, readonly string[]>();

  specifiersOf(uri: string, text: string): readonly string[] {
    const known = this.byText.get(text);
    if (known !== undefined) return known;
    const specifiers = importSpecifiersOf(parseSourceFile(uri, text));
    if (this.byText.size >= LIMIT) this.byText.delete(this.byText.keys().next().value!);
    this.byText.set(text, specifiers);
    return specifiers;
  }
}
