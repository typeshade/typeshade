import type { RhiDevice } from '../../rhi/rhi.js';
import { frameScopes } from '../runtime/recording.js';

export type PassVerb = 'dispatch' | 'draw';

export interface PassCall {
  readonly verb: PassVerb;
  readonly host: unknown;
}

export const passEncoders = new WeakMap<object, object>();
export const submittedEncoders = new WeakSet<object>();
export const activeFramePasses = new WeakSet<object>();

const PASS_NAME = { dispatch: 'GPUComputePassEncoder', draw: 'GPURenderPassEncoder' } as const;
const SIGNATURE = {
  dispatch: 'dispatch(pass, bindings, workgroups, { encoder })',
  draw: 'draw(pass, bindings, geometry, { encoder })',
} as const;

const refusal = (message: string): TypeError => new TypeError(message);

const isEncoder = (native: object): boolean =>
  'beginComputePass' in native || frameScopes.has(native);

export const notPassRefusal = (verb: PassVerb): TypeError =>
  refusal(`${verb}() takes { encoder } only when it records into a ${PASS_NAME[verb]}.`);

function hostPassOf(rhi: RhiDevice, target: object, verb: PassVerb): object | undefined {
  if ('rhiPass' in target) return undefined;
  const inner = 'raw' in target ? (target as { raw: object }).raw : target;
  const kind = verb === 'dispatch' ? 'compute-pass' : 'render-pass';
  return rhi.fromNative(kind, inner) === undefined ? undefined : rhi.toNative(inner);
}

function named(rhi: RhiDevice, pass: object, call: PassCall): object {
  const { verb } = call;
  const given = Object(call.host) as { encoder?: unknown };
  const inner = Object(given.encoder) as { encoder?: object };
  const encoder = inner.encoder ?? inner;
  const native = given.encoder === undefined ? undefined : rhi.toNative(encoder);
  if (native === undefined || !isEncoder(native))
    throw refusal(
      `${verb}() into a ${PASS_NAME[verb]} needs the encoder that began the pass: write ${SIGNATURE[verb]}.`,
    );
  const before = passEncoders.get(pass);
  if (before !== undefined && before !== native)
    throw refusal(
      `${verb}() was given a different encoder for this ${PASS_NAME[verb]} than before: a pass belongs to one GPUCommandEncoder.`,
    );
  if (submittedEncoders.has(native))
    throw refusal(
      `${verb}() was given a GPUCommandEncoder that was submitted already: record into a new encoder.`,
    );
  return native;
}

export function recordsVia<T>(
  rhi: RhiDevice,
  target: object,
  call: PassCall,
  record: () => T,
): { readonly via: object; readonly record: () => T } {
  const pass = hostPassOf(rhi, target, call.verb);
  if (pass === undefined) {
    if (call.host !== undefined) throw notPassRefusal(call.verb);
    return {
      via: rhi.toNative((Object(target) as { encoder?: object }).encoder ?? target),
      record,
    };
  }
  if (call.host === undefined && activeFramePasses.has(pass))
    return { via: rhi.toNative(target), record };
  const encoder = named(rhi, pass, call);
  const bound = (): T => {
    const recorded = record();
    passEncoders.set(pass, encoder);
    return recorded;
  };
  return { via: encoder, record: bound };
}
