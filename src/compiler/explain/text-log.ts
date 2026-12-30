import { plural } from './text-cells.js';
import { visible } from './visible.js';

const MOST_LINES = 20;
const MOST_CHARACTERS = 300;
const INSERTED = /^(?:ERROR|WARNING): 1:\d+/;

function shownLine(line: string): string {
  let shown = '';
  let taken = 0;
  let size = 0;
  const all = [...line];
  for (const c of all) {
    const next = visible(c);
    size += next.length;
    if (size > MOST_CHARACTERS) break;
    shown += next;
    taken++;
  }
  const more = all.length - taken;
  return more === 0 ? shown : `${shown} … and ${plural(more, 'more character')}`;
}

export function logLines(log: string): readonly string[] {
  const lines = log.replace(/[\0\s]+$/, '').split(/\r?\n/);
  const more = lines.length - MOST_LINES;
  return [
    '    log of the driver, with the lines and names of the emitted GLSL:',
    ...lines.slice(0, MOST_LINES).map((line) => `      ${shownLine(line)}`),
    ...(more > 0 ? [`      … and ${plural(more, 'more line')}; --format json gives all`] : []),
    ...(lines.some((line) => INSERTED.test(line))
      ? [
          '    a place that starts with "1:" is in the text that the command put in for the host, ' +
            'and not in the emitted GLSL',
        ]
      : []),
  ];
}
