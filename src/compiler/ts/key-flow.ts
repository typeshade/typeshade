// Implements: Rule 4.1, Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { ShaderType } from '../../core/ir/types.js';
import { functionValueSignature, type FunctionSignature } from './function-values/registry.js';
import { collectionKeyOf, keysOf, recordOf, sameKeys, type KeySet } from './key-types.js';
import { logicalTypeKey } from './optional.js';
import { optionalInner } from './optional/registry.js';
import { unionMembers } from './union/registry.js';

export type KeyFlow = 'same' | 'equal-ids' | 'other-ids' | 'none';

const ORDER: readonly KeyFlow[] = ['same', 'equal-ids', 'other-ids', 'none'];

const worst = (flows: readonly KeyFlow[]): KeyFlow =>
  ORDER[Math.max(0, ...flows.map((f) => ORDER.indexOf(f)))]!;

export const keepsIds = (flow: KeyFlow): boolean => flow === 'same' || flow === 'equal-ids';

function flowOfSets(from: KeySet | undefined, to: KeySet | undefined): KeyFlow {
  if (from === undefined && to === undefined) return 'same';
  if (from === undefined || to === undefined) return 'none';
  if (sameKeys(from, to)) return 'same';
  if (!from.every((k) => to.includes(k))) return 'none';
  return from.every((k, id) => to[id] === k) ? 'equal-ids' : 'other-ids';
}

const flowOfKnownSets = (from: KeySet | undefined, to: KeySet | undefined): KeyFlow =>
  from === undefined || to === undefined ? 'same' : flowOfSets(from, to);

export const isKeyBesideNumber = (a: ShaderType, b: ShaderType): boolean =>
  (keysOf(a) === undefined) !== (keysOf(b) === undefined);

export const keyFlowOfValue = (from: ShaderType, to: ShaderType): KeyFlow =>
  functionValueSignature(optionalInner(from) ?? from) === undefined
    ? keyFlow(from, to, flowOfKnownSets)
    : 'same';

export function keyFlow(from: ShaderType, to: ShaderType, flowOf = flowOfSets): KeyFlow {
  const inner = optionalInner(from);
  const wanted = optionalInner(to);
  if (inner !== undefined || wanted !== undefined)
    return keyFlow(inner ?? from, wanted ?? to, flowOf);
  const members = unionMembers(from);
  const others = unionMembers(to);
  if (members !== undefined && members.length === others?.length)
    return worst(members.map((m, i) => keyFlow(m, others[i]!, flowOf)));
  if (from.kind === 'array' && to.kind === 'array') {
    const [mine, theirs] = [recordOf(from)?.keys, recordOf(to)?.keys];
    const record = flowOf(mine, theirs) === 'same' ? 'same' : 'none';
    return worst([record, keyFlow(from.elem, to.elem, flowOf)]);
  }
  if (from.kind === 'collection' && to.kind === 'collection')
    return flowOf(keysOf(collectionKeyOf(from)), keysOf(collectionKeyOf(to)));
  const [held, called] = [functionValueSignature(from), functionValueSignature(to)];
  if (held !== undefined && called !== undefined)
    return worst([parameterFlow(held, called), resultFlow(held, called)]);
  return flowOf(keysOf(from), keysOf(to));
}

export function parameterFlow(from: FunctionSignature, to: FunctionSignature): KeyFlow {
  const count = Math.max(from.params.length, to.params.length);
  const flows = Array.from({ length: count }, (_, i): KeyFlow => {
    const passed = to.params[i] ?? to.rest;
    const taken = from.params[i] ?? from.rest;
    return passed === undefined || taken === undefined ? 'same' : keyFlow(passed, taken);
  });
  const both = to.rest !== undefined && from.rest !== undefined;
  return worst(both ? [...flows, keyFlow(to.rest, from.rest)] : flows);
}

export const resultFlow = (from: FunctionSignature, to: FunctionSignature): KeyFlow =>
  to.ret.kind === 'void' || from.ret.kind === 'void' ? 'same' : keyFlow(from.ret, to.ret);

export function passesResult(from: ShaderType, to: ShaderType): boolean {
  if (to.kind === 'void' || from.kind === 'void') return true;
  const flow = keyFlow(from, to);
  if (keepsIds(flow)) return true;
  const known = unionMembers(from) === undefined;
  return flow === 'other-ids' && known && logicalTypeKey(from) === logicalTypeKey(to);
}

export const signatureFlow = (from: FunctionSignature, to: FunctionSignature): KeyFlow =>
  worst([parameterFlow(from, to), resultFlow(from, to)]);
