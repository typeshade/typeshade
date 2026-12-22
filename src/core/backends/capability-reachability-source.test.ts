import { describe, it, expect } from 'bun:test';
import type { Capability } from '../ir/index.js';
import { reflect } from '../reflect.js';
import { compile } from '../../compiler/ts/compile.js';
import { ALL_CAPABILITIES } from '../ir/nodes.js';
import { WITNESSES } from '../testing/capability-witness-table.js';
import { NO_SOURCE_WITNESS, SOURCE_WITNESSES } from '../testing/capability-source-witnesses.js';

describe('every capability has a "use typeshade" source witness (S3)', () => {
  it('claims every capability exactly once, as reachable from source or as not', () => {
    const unclaimed = ALL_CAPABILITIES.filter(
      (cap) => !(cap in SOURCE_WITNESSES) && !(cap in NO_SOURCE_WITNESS),
    );
    expect(unclaimed).toEqual([]);
    const both = ALL_CAPABILITIES.filter(
      (cap) => cap in SOURCE_WITNESSES && cap in NO_SOURCE_WITNESS,
    );
    expect(both).toEqual([]);
  });

  it('compiles every source witness clean, and reflect() names the capability, as required or as optional (change 0194)', () => {
    const wrong: string[] = [];
    for (const [cap, src] of Object.entries(SOURCE_WITNESSES)) {
      const result = compile(src);
      const errors = result.diagnostics.filter((d) => d.category === 'error');
      if (errors.length > 0) {
        wrong.push(`${cap}: ${errors[0]?.message ?? ''}`);
        continue;
      }
      if (result.module === undefined) {
        wrong.push(`${cap}: compiled with no module`);
        continue;
      }
      const reflected = reflect(result.module);
      const features = [...reflected.requiredFeatures, ...reflected.optionalFeatures];
      if (!features.includes(cap as Capability)) {
        wrong.push(`${cap}: requiredFeatures is ${JSON.stringify(features)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('loses the NO_SOURCE_WITNESS entry of a capability an author can now reach', () => {
    const reachable: string[] = [];
    for (const [cap, entry] of Object.entries(NO_SOURCE_WITNESS)) {
      if (entry.probe === undefined) continue;
      const result = compile(entry.probe);
      const errors = result.diagnostics.filter((d) => d.category === 'error');
      if (errors.length === 0) reachable.push(cap);
    }
    expect(
      reachable,
      'This capability now compiles from source — move it to SOURCE_WITNESSES in the same ' +
        'commit, so the host learns it needs the device feature.',
    ).toEqual([]);
  });

  it('gives a host-only witness a NO_SOURCE_WITNESS entry with no probe', () => {
    const wrong = (Object.keys(WITNESSES) as Capability[])
      .filter((cap) => WITNESSES[cap].kind === 'hostOnly')
      .filter((cap) => {
        const entry = NO_SOURCE_WITNESS[cap];
        return entry === undefined || entry.probe !== undefined;
      })
      .sort();
    expect(wrong).toEqual([]);
  });

  it('states a reason that cites an issue, a roadmap row or the host-only rule', () => {
    const vague = Object.entries(NO_SOURCE_WITNESS)
      .filter(([, entry]) => !/#\d+|roadmap|host-only/.test(entry.reason))
      .map(([cap]) => cap);
    expect(vague).toEqual([]);
  });
});
