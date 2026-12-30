import { CHECK_FORMATS, type CheckFormat } from './format.js';
import { DRIVERS, EXPLAIN_FORMATS, type DriverName } from './explain/formats.js';

interface ParsedArgs {
  readonly command?: string | undefined;
  readonly paths: readonly string[];
  readonly format: CheckFormat;
  readonly deprecations: boolean;
  readonly check: boolean;
  readonly allowEmpty: boolean;
  readonly project?: string | undefined;
  readonly driver?: DriverName | undefined;
  readonly browser?: string | undefined;
  readonly against?: string | undefined;
  readonly inputs?: string | undefined;
  readonly host?: string | undefined;
  readonly agents?: boolean | undefined;
  readonly help: boolean;
  readonly version: boolean;
  readonly error?: string;
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  let command: string | undefined;
  const paths: string[] = [];
  let format: CheckFormat = 'text';
  let deprecations = false;
  let check = false;
  let allowEmpty = false;
  let project: string | undefined;
  let agents: boolean | undefined;
  let driver: DriverName | undefined;
  let browser: string | undefined;
  let against: string | undefined;
  let inputs: string | undefined;
  let hostFile: string | undefined;
  let help = false;
  let version = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') help = true;
    else if (arg === '-v' || arg === '--version') version = true;
    else if (arg === '--deprecations') deprecations = true;
    else if (arg === '--check') check = true;
    else if (arg === '--allow-empty') allowEmpty = true;
    else if (arg === '--agents' || arg === '--no-agents') {
      if (agents === (arg !== '--agents'))
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          help,
          version,
          error: '--agents and --no-agents cannot be used together.',
        };
      agents = arg === '--agents';
    } else if (arg === '--project' || arg.startsWith('--project=')) {
      project = arg === '--project' ? argv[++i] : arg.slice('--project='.length);
      if (!project)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          help,
          version,
          error: '--project needs a host tsconfig path.',
        };
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const value = arg === '--format' ? argv[++i] : arg.slice('--format='.length);
      const formats: readonly string[] =
        command === 'explain' || command === 'results' ? EXPLAIN_FORMATS : CHECK_FORMATS;
      if (!formats.includes(value ?? '')) {
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: `--format takes one of ${formats.join(', ')}; got ${value === undefined ? 'nothing' : JSON.stringify(value)}.`,
        };
      }
      format = value as CheckFormat;
    } else if (arg === '--against' || arg.startsWith('--against=')) {
      against = arg === '--against' ? argv[++i] : arg.slice('--against='.length);
      if (!against)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: '--against needs the path of a file that explain or results --format json wrote.',
        };
    } else if (arg === '--inputs' || arg.startsWith('--inputs=')) {
      inputs = arg === '--inputs' ? argv[++i] : arg.slice('--inputs='.length);
      if (!inputs)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: '--inputs needs the path of a JSON file of inputs.',
        };
    } else if (arg === '--host' || arg.startsWith('--host=')) {
      hostFile = arg === '--host' ? argv[++i] : arg.slice('--host='.length);
      if (!hostFile)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: '--host needs the path of a "use typeshade" file of host functions.',
        };
    } else if (arg === '--driver' || arg.startsWith('--driver=')) {
      const value = arg === '--driver' ? argv[++i] : arg.slice('--driver='.length);
      driver = DRIVERS.find((name) => name === value);
      if (driver === undefined)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: `--driver takes ${DRIVERS.join(', ')}; got ${value === undefined ? 'nothing' : JSON.stringify(value)}.`,
        };
    } else if (arg === '--browser' || arg.startsWith('--browser=')) {
      browser = arg === '--browser' ? argv[++i] : arg.slice('--browser='.length);
      if (!browser)
        return {
          paths,
          format,
          deprecations,
          check,
          allowEmpty,
          project,
          help,
          version,
          error: '--browser needs the path of a Chromium, such as chrome.exe.',
        };
    } else if (arg.startsWith('-')) {
      return {
        paths,
        format,
        deprecations,
        check,
        allowEmpty,
        project,
        help,
        version,
        error: `Unknown option ${arg}.`,
      };
    } else if (command === undefined) command = arg;
    else paths.push(arg);
  }
  return {
    command,
    paths,
    format,
    deprecations,
    check,
    allowEmpty,
    project,
    agents,
    driver,
    browser,
    against,
    inputs,
    host: hostFile,
    help,
    version,
  };
}
