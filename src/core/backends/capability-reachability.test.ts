// Verifies: Rule 4.7, Rule 9.3, Rule 10.4, Rule 10.5 (docs/language-design.md; traced in reqs/).

import { describe, it, expect } from 'bun:test';
import { arrayT, f32T, type Capability } from '../ir/index.js';
import { emitModule, wgslBackend } from './wgsl.js';
import { emitGlslModule, glslEs300Backend } from './glsl.js';
import { fragProbe } from '../testing/capability-probes.js';
import {
  describeWitness,
  hostOnly,
  resolve,
  type Witness,
} from '../testing/capability-witness-resolvers.js';
import { UNREACHABLE_ALLOWLIST, WITNESSES } from '../testing/capability-witness-table.js';

describe('capability reachability (X-GIS #1681 A3)', () => {
  it('resolver sanity — every witness kind distinguishes a real surface from a missing one', () => {
    const probes: ReadonlyArray<readonly [string, Capability, Witness, boolean]> = [
      [
        'moduleShape +',
        'storageBuffer',
        {
          kind: 'moduleShape',
          what: "a module carrying a binding with space 'storage'",
          build: () => ({
            consts: [],
            structs: [],
            bindings: [
              {
                group: 0,
                binding: 0,
                name: 'probe_data',
                space: 'storage',
                access: 'read',
                type: arrayT(f32T),
              },
            ],
            funcs: [],
          }),
        },
        true,
      ],
      [
        'moduleShape -',
        'storageBuffer',
        {
          kind: 'moduleShape',
          what: 'a module with no storage binding',
          build: () => fragProbe(),
        },
        false,
      ],
      ['typeConstant +', 'f16', { kind: 'typeConstant', id: 'f32T' }, true],
      ['typeConstant -', 'f16', { kind: 'typeConstant', id: 'f128T' }, false],
      ['intrinsic +', 'subgroups', { kind: 'intrinsic', id: 'sin' }, true],
      ['intrinsic -', 'subgroups', { kind: 'intrinsic', id: 'notAnIntrinsic' }, false],
      ['builtin +', 'multiview', { kind: 'builtin', id: 'front_facing' }, true],
      ['builtin -', 'multiview', { kind: 'builtin', id: 'not_a_builtin' }, false],
      ['hostOnly +', 'floatRenderTarget', hostOnly('floatRenderTarget'), true],
      ['hostOnly -', 'f16', hostOnly('f16'), false],
    ];
    expect(
      probes
        .filter(([, cap, w, want]) => resolve(cap, w) !== want)
        .map(([label]) => label)
        .sort(),
      'The witness RESOLVER is broken — it no longer distinguishes a present authoring ' +
        'surface from an absent one, so both ratchet arms below are vacuous. Fix the ' +
        'resolver (or the probe, if the surface it names legitimately moved) before ' +
        'trusting anything else in this file.',
    ).toEqual([]);
  });

  it('every witnessed capability is one a backend actually profiles', () => {
    const profiled = new Set<string>([
      ...Object.keys(glslEs300Backend.capProfile),
      ...Object.keys(wgslBackend.capProfile),
    ]);
    expect(
      Object.keys(WITNESSES)
        .filter((c) => !profiled.has(c))
        .sort(),
      'Capability with a witness here but NO row in either backend capProfile — the ' +
        'cap is unsupported everywhere and the witness is pointing at nothing. Delete ' +
        'the capability, or give some backend a row.',
    ).toEqual([]);
  });

  it('every capability outside the allowlist has a witness that RESOLVES', () => {
    const unreachable = (Object.keys(WITNESSES) as Capability[])
      .filter((c) => UNREACHABLE_ALLOWLIST[c] === undefined)
      .filter((c) => !resolve(c, WITNESSES[c]))
      .map((c) => `${c} (witness: ${describeWitness(WITNESSES[c])})`)
      .sort();
    expect(
      unreachable,
      'Capability an author can DECLARE but cannot USE — its witness does not resolve ' +
        'against the real surface. That is not a harmless no-op: on WebGPU an `enable`d ' +
        'feature is a device requirement, so a module that enables it and uses nothing ' +
        'can fail pipeline creation on a device that lacks it. Build the authoring ' +
        'surface the witness names instead; if the capability is genuinely principled ' +
        'without one, add it to UNREACHABLE_ALLOWLIST here, in this commit, with a ' +
        'rationale and an issue number.',
    ).toEqual([]);
  });

  it('an allowlisted capability that BECAME reachable must lose its entry', () => {
    const stale = (Object.keys(UNREACHABLE_ALLOWLIST) as Capability[])
      .filter((c) => resolve(c, WITNESSES[c]))
      .sort();
    expect(
      stale,
      'Allowlisted capability is now REACHABLE — its witness resolves. Delete the ' +
        'UNREACHABLE_ALLOWLIST entry in the SAME commit that made it reachable; this ' +
        'ratchet shrinks in both directions, so a stale exemption is a failure, not slack.',
    ).toEqual([]);
  });

  it('emits the probe module on both backends', () => {
    expect(emitModule(fragProbe())).toContain('@fragment');
    expect(emitGlslModule(fragProbe(), 'fragment')).toContain('void main');
  });

  it('gives every allowlisted capability a directive on some backend row', () => {
    const directiveFree = (Object.keys(UNREACHABLE_ALLOWLIST) as Capability[])
      .filter(
        (cap) =>
          ![glslEs300Backend, wgslBackend].some(
            (be) => be.capProfile[cap]?.directive !== undefined,
          ),
      )
      .sort();
    expect(directiveFree).toEqual([]);
  });

  it('every allowlist entry states a reason and cites an issue', () => {
    expect(
      Object.entries(UNREACHABLE_ALLOWLIST)
        .filter(([, reason]) => reason === undefined || !/#\d+/.test(reason))
        .map(([cap]) => cap)
        .sort(),
      'UNREACHABLE_ALLOWLIST entry with no issue number — an exemption nobody can trace ' +
        'is an exemption nobody will remove.',
    ).toEqual([]);
  });
});
