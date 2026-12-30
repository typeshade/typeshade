import type { FuncDecl } from '../ir/index.js';
import { exactly, notKnown, times, type Count, type Place } from './count.js';
import type { Flow } from './flow.js';
import { FlowPaths } from './flow-paths.js';
import { runsMeasure, type Runs } from './measures.js';
import { keyOf, type Cycle, type MarkedProgram } from './origins.js';
import { PathWalk } from './path-walk.js';
import type { ForStmt } from './turns.js';

export interface RunCounts {
  readonly ofFunction: (f: FuncDecl) => Count;
  readonly ofLoop: (key: string) => Count;
}

export interface KnownPlaces {
  readonly at: Place;
  readonly nameOf: (f: FuncDecl) => Place;
  readonly placeOfLoop: (key: string) => Place;
  readonly turnsOfLoop: (key: string) => Count;
}

export const CALLS_ITSELF = 'it calls itself, directly or through another function';

const functionKey = (f: FuncDecl): string => `function ${keyOf(f.span!)}`;
const loopKey = (key: string): string => `loop ${key}`;

export function countRuns(
  program: MarkedProgram,
  entry: FuncDecl,
  { at, nameOf, placeOfLoop, turnsOfLoop }: KnownPlaces,
): RunCounts {
  const cycles = new Map(program.cycles.flatMap((c) => c.members.map((f) => [f.name, c])));
  const inside = new Set<Cycle>();
  const keyIn = (loop: ForStmt): string => program.loopOf(loop)!.key;
  const once = (key: string): Flow<Runs> => ({ next: new Map([[key, exactly(1)]]) });
  const flows = new FlowPaths<Runs>(runsMeasure(at), (loop) => {
    const key = keyIn(loop);
    const { value, unknown } = turnsOfLoop(key);
    return value === null ? { once: unknown[0]! } : { turns: value, at: placeOfLoop(key) };
  });
  const paths = {
    pass: flows.pass,
    then: flows.then,
    leave: flows.leave,
    choice: flows.choice,
    outOfSwitch: flows.outOfSwitch,
    ofCall: flows.ofCall,
    loop: (loop: ForStmt, turn: Parameters<typeof flows.loop>[1]) =>
      flows.loop(loop, { ...turn, body: flows.then(once(loopKey(keyIn(loop))), turn.body) }),
  };
  const ofFunction = (f: FuncDecl): Flow<Runs> => {
    const { span } = program.originOf(f)!.fn;
    const body = walk.ofFunction(f);
    return span === undefined ? body : flows.then(once(functionKey(f)), body);
  };
  const ofCycle = (cycle: Cycle): Flow<Runs> => {
    if (inside.has(cycle)) return flows.pass;
    inside.add(cycle);
    const members = program.written.filter((f) => cycles.get(f.name) === cycle);
    const bodies = members.map((f): Flow<Runs> => {
      const unknown = { ...nameOf(f), reason: CALLS_ITSELF };
      const all = flows.flows.most(ofFunction(f))!;
      return { next: new Map([...all].map(([k, c]) => [k, times(notKnown(unknown), c, at)])) };
    });
    inside.delete(cycle);
    const loop = { next: new Map([[loopKey(cycle.loop.key), turnsOfLoop(cycle.loop.key)]]) };
    return bodies.reduce(flows.then, loop);
  };
  const walk: PathWalk<Flow<Runs>> = new PathWalk(
    {
      functions: program.written,
      valueOf: () => undefined,
      takesOneArm: (e) =>
        e.cond.type.kind !== 'vec' && program.originOf(e)?.form.takesBothValues !== true,
      continuesItsIf: () => false,
      looksInConsoleCalls: true,
      called: (callee) => {
        const cycle = cycles.get(callee.name);
        return cycle === undefined ? ofFunction(callee) : ofCycle(cycle);
      },
    },
    paths,
  );
  const all = flows.flows.most(ofFunction(entry))!;
  const count = (key: string): Count => all.get(key) ?? exactly(0);
  return {
    ofFunction: (f) => count(functionKey(f)),
    ofLoop: (key) => count(loopKey(key)),
  };
}
