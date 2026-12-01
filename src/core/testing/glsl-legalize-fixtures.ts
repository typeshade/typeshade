import { emitGlslModule } from 'typeshade';
import { vec4fT, f32T } from 'typeshade/core/ir';
import {
  fn,
  module as dslModule,
  ioStruct,
  builtin,
  location,
  vec4,
  If,
  Discard,
} from 'typeshade/core/ir';
import { keepHelpers } from './keep-helpers.js';

export function ctorSpans(text: string, names: readonly string[]): string[] {
  const spans: string[] = [];
  for (const n of names) {
    for (let i = text.indexOf(`${n}(`); i >= 0; i = text.indexOf(`${n}(`, i + 1)) {
      let depth = 0;
      let j = i + n.length;
      for (; j < text.length; j++) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')' && --depth === 0) {
          j++;
          break;
        }
      }
      spans.push(text.slice(i, j));
    }
  }
  return spans;
}

export const emitKeepingHelpers = keepHelpers(emitGlslModule);

export const discardingHelper = (name: string) =>
  fn(name, { v: f32T }, ({ v }) => {
    If(v.lt(0), () => {
      Discard();
    });
    return vec4(v, v, v, 1);
  });

const DirectDiscardOutput = ioStruct('OutA', { color: location(0, vec4fT) });
const directDiscardingHelper = discardingHelper('helper_a');
const directDiscardEntry = fn(
  'fs_a',
  { pos: builtin('position', vec4fT) },
  DirectDiscardOutput.type,
  ({ pos }) => DirectDiscardOutput.construct({ color: directDiscardingHelper(pos.x) }),
  { stage: 'fragment' },
);
export const directDiscardModule = dslModule({
  uses: [DirectDiscardOutput],
  funcs: [directDiscardingHelper, directDiscardEntry],
});
