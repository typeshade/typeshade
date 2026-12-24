import type { ClassLikeDeclaration } from 'typescript/ast';
import { isPropertyDeclaration } from 'typescript/ast/is';
import { bodiesOf } from '../class-names/class-bodies.js';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { nameOf } from '../lower/class-methods/early-fields.js';
import { mixinShown } from '../mixins.js';
import type { CollectedStruct } from '../struct-model.js';
import { declaredFieldsOf } from '../tagged/hierarchy.js';

export interface Step {
  readonly cls: CollectedStruct;
  readonly name: string;
  readonly known: ReadonlySet<string>;
  readonly body: ClassLikeDeclaration | undefined;
}

export interface Steps {
  readonly list: readonly Step[];
  readonly firstOf: (level: number) => number;
  readonly lastOf: (level: number) => number;
  readonly ofBody: (level: number, body: ClassLikeDeclaration | undefined) => number;
}

const cache = new WeakMap<readonly CollectedStruct[], Steps>();

const propertiesOf = (body: ClassLikeDeclaration): string[] =>
  body.members.filter(isPropertyDeclaration).flatMap((m) => {
    const written = writtenMemberName(m.name);
    return written === undefined ? [] : [emittedMemberName(written)];
  });

function stepsOfClass(cls: CollectedStruct, above: ReadonlySet<string>): Step[] {
  const all = new Set(declaredFieldsOf(cls).map((f) => f.name));
  const [own, ...mixins] = bodiesOf(cls);
  const steps: Step[] = [{ cls, name: nameOf(cls), known: all, body: own }];
  let known = above;
  for (const body of mixins.reverse()) {
    known = new Set([...known, ...propertiesOf(body)]);
    steps.splice(1, 0, { cls, name: mixinShown(body), known, body });
  }
  return steps;
}

export function stepsOf(chain: readonly CollectedStruct[]): Steps {
  const cached = cache.get(chain);
  if (cached !== undefined) return cached;
  const groups = chain.map((cls, i) =>
    stepsOfClass(cls, new Set(chain[i + 1] && declaredFieldsOf(chain[i + 1]!).map((f) => f.name))),
  );
  const starts = groups.map((_, i) => groups.slice(0, i).flat().length);
  const steps: Steps = {
    list: groups.flat(),
    firstOf: (level) => starts[level]!,
    lastOf: (level) => starts[level]! + groups[level]!.length - 1,
    ofBody: (level, body) => {
      const at = body === undefined || level < 0 ? -1 : bodiesOf(chain[level]!).indexOf(body);
      return at < 0 ? -1 : starts[level]! + at;
    },
  };
  cache.set(chain, steps);
  return steps;
}
