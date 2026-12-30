import { type UniformityViolation } from '../../../core/passes/uniformity.js';
import { type DerivativeRewriteReason } from '../../../core/passes/derivative-rewrite.js';

interface Site {
  readonly reached: string;
  readonly move: string;
  readonly on?: string;
  readonly instead?: string;
}

const CHOSEN = 'in code that a union tag or a held function chooses, and the choice reads';

const UNIFORMITY_SITES: Readonly<Record<UniformityViolation['via'], Site>> = {
  branch: {
    reached: 'under',
    move: 'Move it out of the branch',
    on: 'branch on',
  },
  'short-circuit': {
    reached: 'on the right of an && or || whose left side reads',
    move: 'Call it before the && or ||',
    on: 'make the left side',
  },
  conditional: {
    reached: 'in an arm of a ?: whose condition reads',
    move: 'Call it before the ?:',
    on: 'make the condition',
  },
  'optional-chain': {
    reached: 'behind a ?. whose receiver depends on',
    move: 'Call it before the ?.',
    on: 'make the receiver depend on',
  },
  dispatch: {
    reached: CHOSEN,
    move: 'Call it before the choice',
    on: 'choose on',
  },
  'held-function': {
    reached: `${CHOSEN} a function value that holds`,
    move: 'Call it before the choice',
    instead: 'pass that value to the function as an argument, so that it captures nothing',
  },
  'held-union': {
    reached: `${CHOSEN} a union value that holds`,
    move: 'Call it before the choice',
  },
  loop: {
    reached: 'in a loop whose condition reads',
    move: 'Move it out of the loop',
    on: 'bound the loop by',
  },
  return: {
    reached: 'after a return taken under',
    move: 'Move it above the return',
    on: 'return on',
  },
  'loop-return': {
    reached: 'after a return taken inside a loop under',
    move: 'Move it above the loop',
    on: 'return on',
  },
  'bound-return': {
    reached: 'after a return inside a loop whose condition reads',
    move: 'Move it above the loop',
    on: 'bound the loop by',
  },
  break: {
    reached: 'in a loop some invocations leave by a break taken under',
    move: 'Move it out of the loop',
    on: 'break on',
  },
  continue: {
    reached: 'in a loop where some invocations skip ahead by a continue taken under',
    move: 'Move it out of the loop',
    on: 'continue on',
  },
  'switch-break': {
    reached: 'after a break out of the switch taken under',
    move: 'Move it above the break',
    on: 'break on',
  },
};

export function uniformityMessage(v: UniformityViolation): string {
  const site = UNIFORMITY_SITES[v.via];
  const reached = `${site.reached} ${v.cause}`;
  const instead =
    site.on === undefined
      ? site.instead
      : `${site.on} a value the whole workgroup shares (a uniform, a module const, ` +
        `builtin<"workgroup_id">)`;
  const remedy = instead === undefined ? `${site.move}.` : `${site.move}, or ${instead}.`;
  if (v.kind === 'subgroup') {
    return (
      `${v.callee}() is reached ${reached}, and every invocation of the subgroup has to reach ` +
      `it together: WGSL's subgroup_uniformity rule refuses the call where one may not. ${remedy}`
    );
  }
  return (
    `${v.callee}() is reached ${reached}, and every invocation of the workgroup has ` +
    `to reach it: one that does not is a workgroup that waits forever. ${remedy}`
  );
}

const HOIST_PAST: Readonly<Record<UniformityViolation['via'], string>> = {
  branch: 'the branch',
  'short-circuit': 'the && or ||',
  conditional: 'the ?:',
  'optional-chain': 'the ?.',
  dispatch: 'the choice',
  'held-function': 'the choice',
  'held-union': 'the choice',
  loop: 'the loop',
  return: 'the return',
  'loop-return': 'the loop',
  'bound-return': 'the loop',
  break: 'the loop',
  continue: 'the loop',
  'switch-break': 'the break',
};

function unreachedReason(
  r: DerivativeRewriteReason,
  via: UniformityViolation['via'],
  isCaptureStore: (name: string) => boolean,
  written: (name: string) => string,
): string {
  const isChoice = HOIST_PAST[via] === 'the choice';
  switch (r.kind) {
    case 'memory':
      if (isCaptureStore(r.name))
        return (
          'its operand reads a captured variable, which the compiler keeps in a module variable ' +
          'that the program writes'
        );
      return `its operand reads "${written(r.name)}", which the ${isChoice ? 'program' : 'branch'} writes`;
    case 'host-write':
      return (
        `its operand reads "${written(r.name)}", which a function the host supplies can write, and ` +
        `such a call runs in between`
      );
    case 'atomic':
      return 'its operand depends on an atomic operation';
    case 'subgroup':
      return 'its operand depends on a subgroup operation, whose value depends on which invocations run it';
    case 'log':
      return (
        'its operand logs, and a log stays where the program runs it. Write the log as a ' +
        'statement of its own'
      );
    case 'loop-trips':
      return 'its operand is computed in a loop whose trip count is not a constant';
    case 'no-gradient': {
      const kind = r.what === 'depth' ? 'depth texture' : 'texture_1d';
      return (
        `"${r.texture}" is a ${kind}, which has no gradient form, and its arguments are ` +
        `computed in the ${isChoice ? 'code that is chosen' : 'branch'}`
      );
    }
    case 'loop-variant':
      return 'its operand changes on each iteration of a loop that not every invocation runs';
    case 'capture':
      return (
        'its operand reads a value that the chosen function captured, and a neighbouring ' +
        'invocation that chose another function can hold another value in its place'
      );
    case 'rounds':
      return `the program has more such calls than the ${String(r.most)} that the compiler moves`;
    case 'other':
      return 'its operand depends on a value the compiler cannot recompute there';
  }
}

export function unreachedMessage(
  v: UniformityViolation,
  reason: DerivativeRewriteReason,
  isCaptureStore: (name: string) => boolean,
  written: (name: string) => string,
): string {
  const because = unreachedReason(reason, v.via, isCaptureStore, written);
  const site = UNIFORMITY_SITES[v.via];
  const past = HOIST_PAST[v.via];
  const reached = `${v.callee}() is reached ${site.reached} ${v.cause}, which WGSL's derivative_uniformity rule refuses: `;
  return v.isDerivativeBuiltin
    ? `${reached}it differences neighbouring invocations, and one that did not run has no value ` +
        `to difference against. The compiler could not compute it before ${past}: ` +
        `${because}. Compute the value it differences before ${past}, call ` +
        `${v.callee}() there, and use the result inside.`
    : `${reached}the implicit level of detail is a difference between neighbouring invocations, ` +
        `and one that did not run has no value to difference against. The compiler could not ` +
        `compute the gradients before ${past}: ${because}. Move the call above ` +
        `${past} and select from its result, or call textureSampleLevel or textureSampleGrad ` +
        `with the level or the gradients you want.`;
}
