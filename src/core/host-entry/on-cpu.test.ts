import { describe, expect, it } from 'bun:test';
import type { CpuValue } from '../cpu-runtime.js';
import type { ComputeEntry } from '../host-entry.js';
import type { GeneratedCpu } from './generated-cpu.js';
import { onCpu } from './on-cpu.js';

const entry = {
  fn: 'main',
  wg: [1, 1, 1],
  params: [],
  bindings: [],
  workgroupZero: { seen: [0] },
} as unknown as ComputeEntry;

function generated(body: (cpu: GeneratedCpu) => void): GeneratedCpu {
  const cpu: GeneratedCpu = {
    F: {
      main: () => {
        body(cpu);
        return 0 as CpuValue;
      },
    },
    $: { bindings: {}, vars: {} },
  };
  return cpu;
}

describe('a run on the CPU tier', () => {
  it('starts each workgroup from workgroup memory of its own zeros', () => {
    const before: number[] = [];
    const cpu = generated(({ $ }) => {
      const seen = $.vars['seen'] as unknown as number[];
      before.push(seen[0]!++);
    });
    onCpu(cpu, entry, {}, [2, 1, 1]);
    onCpu(cpu, entry, {}, [1, 1, 1]);
    expect(before).toEqual([0, 0, 0]);
  });

  it('leaves no invocation for a helper the host calls afterwards, also when it throws', () => {
    const cpu = generated(() => undefined);
    onCpu(cpu, entry, {}, [1, 1, 1]);
    expect(cpu.$.invocation).toBeUndefined();
    const failing = generated(() => {
      throw new Error('stop');
    });
    expect(() => onCpu(failing, entry, {}, [1, 1, 1])).toThrow('stop');
    expect(failing.$.invocation).toBeUndefined();
  });
});
