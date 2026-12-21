import { WGSL_SPEC_DESCRIPTIONS } from '../wgsl-spec/descriptions.js';
import { TSDOC_WIDTH, wrapText } from './tsdoc.js';

export function noticeBlock(notice: string = WGSL_SPEC_DESCRIPTIONS.notice): string {
  if (notice.includes('*/')) throw new Error("the notice holds '*/'");
  const lines = wrapText(notice, TSDOC_WIDTH - 3);
  return ['/*', ...lines.map((line) => (line === '' ? ' *' : ` * ${line}`)), ' */'].join('\n');
}
