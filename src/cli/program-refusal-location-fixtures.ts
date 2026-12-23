import { expect } from 'bun:test';
import { type CliHost, runCli } from './run.js';
import {
  short,
  compilerSays,
  opened,
  editorSays,
  Files,
  Said,
} from '../language-service/program-refusal-location-fixtures.js';

export const check = (files: Files): { status: number; text: string } => {
  const disk: Record<string, string> = { ...files };
  const out: string[] = [];
  const host: CliHost = {
    cwd: '/p',
    readFile: (path) => disk[path],
    writeFile: (path, text) => void (disk[path] = text),
    isSymbolicLink: () => false,
    realPath: (path) => path,
    kind(path) {
      if (disk[path] !== undefined) return 'file';
      return Object.keys(disk).some((f) => f.startsWith(`${path}/`)) ? 'directory' : undefined;
    },
    list(path) {
      const names = new Set<string>();
      for (const f of Object.keys(disk))
        if (f.startsWith(`${path}/`)) names.add(f.slice(path.length + 1).split('/')[0]!);
      return [...names];
    },
    stdout: (text) => void out.push(text),
    stderr: (text) => void out.push(text),
  };
  const status = runCli(['check', '--format', 'short'], host, { version: '0.0.0' });
  return { status, text: out.join('') };
};

export const lineAndCharacter = (text: string, at: number): string => {
  const before = text.slice(0, at).split('\n');
  return `${String(before.length)}:${String(before[before.length - 1]!.length + 1)}`;
};

export const bothSay = (
  files: Files,
  expected: Readonly<Record<string, readonly Said[]>>,
): void => {
  const service = opened(files);
  const distinct = new Map<string, Said>();
  for (const name of Object.keys(files)) {
    const want = expected[name] ?? [];
    expect<unknown>(compilerSays(files, name), `compile(${short(name)})`).toEqual(want);
    expect(editorSays(service, files, name), `getDiagnostics(${short(name)})`).toEqual(
      want.filter((d) => d.file === short(name)),
    );
    for (const d of want)
      distinct.set(`${d.file}\u0000${d.at}\u0000${d.code}\u0000${d.message}`, d);
  }
  const ran = check(files);
  expect(ran.status, ran.text).toBe(distinct.size > 0 ? 1 : 0);
  for (const d of distinct.values()) {
    const text = files[`/p/${d.file}`]!;
    const row = `${d.file}:${lineAndCharacter(text, text.indexOf(d.at))} - error ${d.code}: ${d.message}`;
    expect(ran.text.split(row), ran.text).toHaveLength(2);
  }
  expect(ran.text.match(/ - error /g) ?? []).toHaveLength(distinct.size);
};
