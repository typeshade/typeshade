export const SPEC_TITLE = 'WebGPU Shading Language';

export function licenceText(licenceFile: string): string {
  const start = licenceFile.indexOf('W3C Software and Document License\n');
  const end = licenceFile.indexOf('GPU for the Web 3-Clause BSD License\n', start);
  const marker = licenceFile.lastIndexOf('\n====', end);
  if (start < 0 || end < 0 || marker < start)
    throw new Error('W3C licence text not found in the licence file of the checkout');
  return licenceFile.slice(start, marker).trim();
}

export function noticeText(commit: string, year: string, licence: string): string {
  return [
    `This file includes material copied from or derived from "${SPEC_TITLE}", https://gpuweb.github.io/gpuweb/wgsl/ (commit ${commit.slice(0, 7)}). Copyright © ${year} World Wide Web Consortium. https://www.w3.org/copyright/software-license-2023/`,
    '',
    `The specification's own notice: Copyright © ${year} World Wide Web Consortium. W3C® liability, trademark and permissive document license rules apply.`,
    '',
    licence,
  ].join('\n');
}
