import type { CliHost } from '../run.js';
import { readInputsFile } from './inputs-file.js';
import type { ResultsRequest } from './results.js';
import { readSavedResults } from './saved-results.js';

interface Call {
  readonly paths: readonly string[];
  readonly format: string;
  readonly check: boolean;
  readonly allowEmpty: boolean;
  readonly deprecations: boolean;
  readonly against?: string | undefined;
  readonly inputs?: string | undefined;
}

export function refusedResultsCall(args: Call): string | undefined {
  if (args.paths.length === 0) return 'name at least one file or directory.';
  if (args.check || args.allowEmpty || args.deprecations || args.format === 'short')
    return 'use paths and optional --format <text|json>, --against and --inputs.';
  if (args.against !== undefined && args.format === 'json')
    return '--against prints text, with no --format json.';
  if (args.against !== undefined && args.inputs !== undefined)
    return '--against takes the inputs of the saved results, with no --inputs.';
  return undefined;
}

export function resultsFiles(
  args: Call,
  host: CliHost,
): Pick<ResultsRequest, 'saved' | 'inputs'> | string {
  if (args.against !== undefined) {
    const saved = readSavedResults(host, args.against);
    return typeof saved === 'string' ? `--against: ${saved}` : { saved };
  }
  if (args.inputs === undefined) return {};
  const value = readInputsFile(host, args.inputs);
  return typeof value === 'string'
    ? `--inputs: ${value}`
    : { inputs: { name: args.inputs, value } };
}
