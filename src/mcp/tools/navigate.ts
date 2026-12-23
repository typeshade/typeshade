import type { TypeshadeLocation, TypeshadePosition } from '../../language-service/types.js';
import type { OpenedFile } from '../documents.js';
import { ToolError } from '../errors.js';
import { plural } from '../format.js';
import { linesOf, toPosition, type PositionInput } from '../text.js';
import type { ToolContext } from './context.js';
import { notAShader, shadersUnder } from './shaders.js';

export interface LocationInput extends PositionInput {
  readonly file: string;
}

export function hover(context: ToolContext, input: LocationInput): string {
  const at = locate(context, input);
  const hover = context.documents.shade.getHover(at.file.uri, at.position);
  if (hover === undefined) {
    return `Nothing to show at ${at.where}: ${JSON.stringify(at.lineText.trim())}`;
  }
  return `${at.where}\n\n${hover.contents}`;
}

export function definition(context: ToolContext, input: LocationInput): string {
  const at = locate(context, input);
  const locations = context.documents.shade.getDefinition(at.file.uri, at.position);
  if (locations.length === 0) {
    const name = identifierAt(at.lineText, at.position.character);
    return name !== undefined && context.vocabulary().has(name)
      ? `${name} is part of TypeShade itself, with no declaration in your files. ` +
          `\`docs\` with name "${name}" describes it.`
      : `No declaration found for the name at ${at.where}.`;
  }
  return listLocations(context, 'Declared at', locations);
}

export function references(context: ToolContext, input: LocationInput): string {
  const at = locate(context, input);
  for (const root of context.workspace.roots) {
    for (const shader of shadersUnder(context.workspace, root).paths) {
      context.documents.open(shader);
    }
  }
  const locations = context.documents.shade.getReferences(at.file.uri, at.position, {
    includeDeclaration: true,
  });
  if (locations.length === 0) return `No references to the name at ${at.where}.`;
  return listLocations(context, `${plural(locations.length, 'reference')}`, locations);
}

function locate(
  { workspace, documents }: ToolContext,
  input: LocationInput,
): { file: OpenedFile; position: TypeshadePosition; lineText: string; where: string } {
  documents.beginRequest();
  const path = workspace.resolve(input.file);
  const display = workspace.display(path);
  if (workspace.isDirectory(path)) throw new ToolError(`${display} is a directory; name one file.`);
  const file = documents.open(path);
  if (!file.isShader) throw new ToolError(notAShader(display));
  const { position, lineText } = toPosition(file.text, input);
  const where = `${display}:${position.line + 1}:${position.character + 1}`;
  return { file, position, lineText, where };
}

function listLocations(
  { workspace }: ToolContext,
  heading: string,
  locations: readonly TypeshadeLocation[],
): string {
  const texts = new Map<string, string[]>();
  const out = [`${heading}:`];
  for (const { uri, range } of locations) {
    if (!texts.has(uri)) texts.set(uri, linesOf(workspace.read(uri) ?? ''));
    const line = texts.get(uri)?.[range.start.line]?.trim() ?? '';
    out.push(
      `${workspace.display(uri)}:${range.start.line + 1}:${range.start.character + 1}  ${line}`,
    );
  }
  return out.join('\n');
}

function identifierAt(lineText: string, character: number): string | undefined {
  const match = [...lineText.matchAll(/[A-Za-z_$][\w$]*/g)].find(
    (m) => m.index <= character && character <= m.index + m[0].length,
  );
  return match?.[0];
}
