import type { CliHost } from '../run.js';
import {
  browserArgs,
  browserAt,
  compilerDll,
  isDirect3D11,
  LOCAL_STATE,
  NO_SIGN_IN_PROBE,
} from './edge.js';
import type { Launch } from './launches.js';
import { linkPage, readLinks, type Shaders } from './page.js';
import type { SystemHost } from './system.js';
import { inTemporaryFolder } from './temporary.js';

export interface OpenBrowser {
  readonly name: string;
  readonly shown: string;
  readonly dll: string;
  link(programs: readonly Shaders[]): Launch;
}

interface Which {
  readonly path: string;
  readonly given: boolean;
}

const policyNote = (name: string): string =>
  `typeshade explain: ${name} did not use the profile folder that the command made. ` +
  'A policy of your company (UserDataDir) may set another one.\n';

const notAChromium = (path: string): string =>
  `"${path}" gave no result, so it may not be a Chromium. --browser takes Chrome, Edge, or the ` +
  'Chromium of Playwright';

export function openBrowser(
  host: CliHost,
  system: SystemHost,
  { path, given }: Which,
  limitMs: number,
): OpenBrowser {
  const { name, shown, folder } = browserAt(host, system, path);
  let noted = false;

  const ask = (work: string, programs: readonly Shaders[]): Launch => {
    const profile = `${work}/profile`;
    const page = `${work}/link.html`;
    system.makeFolder(profile);
    host.writeFile(`${profile}/${LOCAL_STATE}`, NO_SIGN_IN_PROBE);
    host.writeFile(page, linkPage(programs));
    const ran = system.run({
      file: path,
      args: browserArgs(profile, system.fileUrl(page)),
      limitMs,
    });
    if (ran.outcome === 'not-started')
      return { never: `${name} could not be started from ${path}` };
    const answers = ran.outcome === 'limit' ? undefined : readLinks(ran.stdout);
    const unused = host.list(profile).every((entry) => entry === LOCAL_STATE);
    if (unused && !noted && (answers !== undefined || !given)) {
      host.stderr(policyNote(name));
      noted = true;
    }
    if (answers === undefined) {
      if (given && (unused || ran.outcome !== 'limit')) return { nothing: notAChromium(path) };
      return {
        nothing:
          ran.outcome === 'limit'
            ? `the link passed the limit of 5 minutes, and ${name} was stopped`
            : `${name} gave no result. Run the command again, or check that ${name} can run ` +
              'with --headless',
      };
    }
    const first = answers[0];
    if (first === undefined || first.renderer === '')
      return {
        never: `${name} gave no WebGL2 context, so nothing was linked. Check the graphics driver`,
      };
    if (!isDirect3D11(first.renderer))
      return {
        never:
          `FXC did not run: ${name} drew with "${first.renderer}", which is not Direct3D 11. ` +
          'Run the command in a desktop session of Windows',
      };
    const whole = answers.filter((a) => !a.lost && isDirect3D11(a.renderer));
    return whole.length === answers.length
      ? { answers }
      : {
          answers: answers.slice(0, whole.length),
          lost: `${name}'s graphics process stopped during the link`,
        };
  };

  return {
    name,
    shown,
    dll: compilerDll(host, system, path, folder),
    link(programs) {
      const ran = inTemporaryFolder(host, system, (work) => ask(work, programs));
      return typeof ran === 'string' ? { never: ran } : ran;
    },
  };
}
