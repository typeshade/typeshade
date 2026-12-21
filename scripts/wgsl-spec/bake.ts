import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAnchors } from './anchors.js';
import { readFunctions, readMacros } from './functions.js';
import { licenceText, noticeText } from './notice.js';
import {
  anchorsModule,
  descriptionParts,
  descriptionsModule,
  requireIgnored,
  writeDescriptionParts,
} from './write.js';

export interface SpecBakeInput {
  readonly root: string;
  readonly specPath: string;
  readonly lines: readonly string[];
  readonly specCommit: string;
  readonly functionNames: readonly string[];
  readonly typeNames: readonly string[];
  readonly attributeNames: readonly string[];
  readonly builtinValueNames: readonly string[];
}

function licenceFileOf(specPath: string): string {
  const file = readdirSync(specPath).find((name) => /^licen[cs]e\.md$/i.test(name));
  if (file === undefined) throw new Error(`no licence file in ${specPath}`);
  return file;
}

export function bakeSpecModules(input: SpecBakeInput): string[] {
  const macros = readMacros(input.lines);
  const reading = readFunctions(input.lines, (where) => ({ macros, where }));
  const anchors = readAnchors(input.lines, {
    functionNames: input.functionNames,
    functionIds: reading.ids,
    typeNames: input.typeNames,
    attributeNames: input.attributeNames,
    builtinValueNames: input.builtinValueNames,
  });
  const year = execFileSync(
    'git',
    ['-C', input.specPath, 'log', '-1', '--format=%cd', '--date=format:%Y', 'HEAD'],
    {
      encoding: 'utf8',
    },
  ).trim();
  const licence = licenceText(
    readFileSync(join(input.specPath, licenceFileOf(input.specPath)), 'utf8'),
  );
  const notice = noticeText(input.specCommit, year, licence);
  const dir = join(input.root, 'src', 'language-service', 'wgsl-spec');
  mkdirSync(dir, { recursive: true });
  const parts = descriptionParts(reading.texts);
  writeFileSync(join(dir, 'anchors.ts'), anchorsModule(input.specCommit, anchors));
  writeDescriptionParts(join(dir, 'descriptions'), parts);
  writeFileSync(join(dir, 'descriptions.ts'), descriptionsModule(parts, notice));
  requireIgnored(join(input.root, 'bunfig.toml'), [
    'src/language-service/wgsl-spec/anchors.ts',
    'src/language-service/wgsl-spec/descriptions.ts',
    'src/language-service/wgsl-spec/descriptions/**',
  ]);
  const overloads = [...reading.texts.values()].reduce((n, t) => n + t.overloads.length, 0);
  return [
    `${String(reading.texts.size).padStart(4)}  names with specification text (${String(overloads)} overloads)`,
    `${String(reading.proseOnly.length).padStart(4)}  of them from section prose: ${reading.proseOnly.join(', ')}`,
    `${String(reading.withoutText.length).padStart(4)}  sections with no text: ${reading.withoutText.join(', ')}`,
    `${String(Object.keys(anchors.functions).length)} function, ${String(Object.keys(anchors.types).length)} type, ${String(Object.keys(anchors.attributes).length)} attribute, ${String(Object.keys(anchors.builtinValues).length)} built-in value anchors`,
    `→ ${dir} (${String(parts.length)} description files)`,
  ];
}
