import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { computeIds } from './builtin-inputs.js';

const SHADER = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
@compute([8, 4]) export function main(id: builtin<"global_invocation_id">) { out[0] = id.x; }
`;

const main = compile(SHADER, { fileName: '/a.shade.ts' }).module.funcs[0]!;

describe('the built-in ids of one compute invocation agree (rule 2 of change 0229)', () => {
  it('derives the global id from the workgroup id and the local id in each run', () => {
    for (let run = 0; run < 64; run++) {
      const ids = computeIds(main, new Map(), run);
      const [gid, local, group, count] = [
        ids['global_invocation_id'],
        ids['local_invocation_id'],
        ids['workgroup_id'],
        ids['num_workgroups'],
      ] as number[][];
      expect(gid).toEqual([group![0]! * 8 + local![0]!, group![1]! * 4 + local![1]!, group![2]!]);
      expect(ids['local_invocation_index']).toBe(local![0]! + local![1]! * 8);
      expect(group!.every((g, i) => g < count![i]!)).toBe(true);
    }
  });

  it('derives the others from a global id that the author gives', () => {
    const ids = computeIds(main, new Map(), 0, { global_invocation_id: [19, 5, 0] });
    expect(ids['local_invocation_id']).toEqual([3, 1, 0]);
    expect(ids['workgroup_id']).toEqual([2, 1, 0]);
  });
});
