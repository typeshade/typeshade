import { laneLetter } from '../../core/ir/lanes.js';
import { standInStem } from '../host/stand-ins.js';

const OUTPUT = /^((?:flat |centroid )*)out (\w+) (\w+);$/gm;

const partsOf = (type: string, name: string): readonly string[] => {
  const size = /^[iu]?vec([234])$/.exec(type)?.[1];
  return size === undefined
    ? [name]
    : Array.from({ length: Number(size) }, (_, lane) => laneLetter(lane)).map(
        (part) => `${name}.${part}`,
      );
};

export const READS_EACH_OUTPUT = 'a fragment shader that reads each output';

export function outputReader(vertex: string): string {
  const outputs = [...vertex.matchAll(OUTPUT)].map(([, how, type, name]) => ({
    how: how!,
    type: type!,
    name: name!,
  }));
  const parts = outputs.flatMap(({ type, name }) => partsOf(type, name));
  const color = standInStem(vertex);
  return `#version 300 es
precision highp float;
precision highp int;
${outputs.map(({ how, type, name }) => `${how}in ${type} ${name};\n`).join('')}out vec4 ${color}0;
void main() {
  ${color}0 = vec4(${['0.0', ...parts.map((part) => `float(${part})`)].join(' + ')});
}
`;
}
