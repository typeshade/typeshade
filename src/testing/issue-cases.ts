import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface HalvesCodes {
  readonly compiler: readonly string[];
  readonly editor: readonly string[];
}

export type Observation =
  { readonly value: readonly number[] } | HalvesCodes | { readonly throws: string };

export interface IssueForm {
  readonly source: string;
  readonly call?: { readonly fn: string; readonly args: readonly number[] };
  readonly want: number | { readonly refused: readonly string[] | 'any' } | HalvesCodes;
  readonly now?: Observation;
  readonly wantByReading?: string;
}

export interface IssueCase {
  readonly forms: Readonly<Record<string, IssueForm>>;
}

export interface TrackedIssue extends IssueCase {
  readonly number: number;
  readonly path: string;
}

export const ISSUE_CASE_DIRECTORY = fileURLToPath(new URL('./issue-cases/', import.meta.url));

export async function loadIssueCases(
  directory: string = ISSUE_CASE_DIRECTORY,
): Promise<readonly TrackedIssue[]> {
  const files = readdirSync(directory).map((name) => {
    const number = /^([1-9]\d*)\.ts$/.exec(name)?.[1];
    if (number === undefined) {
      throw new Error(`${join(directory, name)}: the name is not <issue number>.ts`);
    }
    return { number: Number(number), name };
  });
  files.sort((a, b) => a.number - b.number);
  const issues: TrackedIssue[] = [];
  for (const { number, name } of files) {
    const file = join(directory, name);
    const module = (await import(pathToFileURL(file).href)) as { default?: IssueCase };
    const forms = module.default?.forms;
    if (forms === undefined || Object.keys(forms).length === 0) {
      throw new Error(`${file}: the case has no forms`);
    }
    issues.push({ number, path: `src/testing/issue-cases/${name}`, forms });
  }
  return issues;
}
