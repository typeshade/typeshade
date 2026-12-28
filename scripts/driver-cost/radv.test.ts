import { describe, expect, test } from 'bun:test';
import { parseStatistics } from './radv.js';

describe('parseStatistics', () => {
  test('reads instructions and registers for each stage', () => {
    const output = `{"stages":1,"Instructions":12,"SGPRs":16,"VGPRs":8,"Latency":40}
{"stages":16,"Instructions":30,"SGPRs":24,"VGPRs":12}
`;
    expect(parseStatistics(output)).toEqual({
      vertex: { instructions: 12, sgprs: 16, vgprs: 8 },
      fragment: { instructions: 30, sgprs: 24, vgprs: 12 },
    });
  });

  test('refuses an output with no instruction count', () => {
    expect(() => parseStatistics('{"stages":32,"SGPRs":1,"VGPRs":1}')).toThrow('no instruction');
  });
});
