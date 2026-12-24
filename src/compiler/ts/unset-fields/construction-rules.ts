import type { SourceSpan } from '../../../core/ir/span.js';
import type { SourceFile } from 'typescript/ast';
import { isClassLikeDeclaration } from 'typescript/ast/is';
import type { FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { levelOfBody } from '../class-names/class-bodies.js';
import { isPrivateName, writtenMemberName } from '../class-names/member-names.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import { moveTheCall, nameOf } from '../lower/class-methods/early-fields.js';
import { initializerSiteOf } from '../lower/class-methods/construction-marks.js';
import {
  declarationIn,
  declarationInBody,
  givesNoValue,
} from '../lower/class-methods/field-declaration.js';
import {
  classFunctionOf,
  declaringClassOf,
  type ConstructionSite,
} from '../lower/class-methods/model.js';
import { optionalAbsence } from '../optional/registry.js';
import type { CollectedStruct } from '../struct-model.js';
import { declaredFieldsOf } from '../tagged/hierarchy.js';
import {
  CLASS_LEVEL,
  OBJECT,
  isUnset,
  mapReasons,
  reasonsOf,
  mapParts,
  partOf,
  partsOf,
  withPart,
  type Shape,
  type Unset,
} from './shape.js';
import { stepsOf, type Step } from './steps.js';
import type { ObjectRules } from './object-rules.js';

const siteOf = (f: FuncDecl): ConstructionSite | undefined => classFunctionOf(f)?.constructs;

const startsAbsent = (f: { type: ShaderType }): boolean =>
  ((optionalAbsence(f.type) ?? 0) & 1) !== 0;

const writtenNames = new WeakMap<readonly CollectedStruct[], Map<string, string>>();

function writtenField(chain: readonly CollectedStruct[], field: string): string {
  const known = writtenNames.get(chain) ?? new Map<string, string>();
  writtenNames.set(chain, known);
  const declared = known.has(field) ? undefined : chain.map((cls) => declarationIn(cls, field));
  const name = declared?.find((d) => d !== undefined)?.name;
  const written = known.get(field) ?? (name && writtenMemberName(name)) ?? field;
  known.set(field, written);
  return written;
}

const stepKey = (chain: readonly CollectedStruct[], step: number): string =>
  `${chain[0]!.decl.name}:${step}`;

const giverOf = (chain: readonly CollectedStruct[], step: number, field: string): string =>
  stepsOf(chain)
    .list.slice(0, step)
    .filter(({ known }) => known.has(field))
    .at(-1)!.name;

const throughVariable =
  (chain: readonly CollectedStruct[], step: number, field: string) =>
  (variable: string): string => {
    const written = writtenField(chain, field);
    return (
      `This reads "${written}" through "${variable}", which was given the object while the ` +
      `constructor of "${stepsOf(chain).list[step]!.name}" ran, before "${written}" had a value. ` +
      `Give "${variable}" the object after its construction.`
    );
  };

function noValueYet(
  chain: readonly CollectedStruct[],
  step: number,
  field: string,
  object: string,
): Unset {
  const isPrivate = isPrivateName(writtenField(chain, field));
  return {
    unset: `${object}:${stepKey(chain, step)}.${field}`,
    ...(isPrivate ? {} : { onceSet: `${object}.${field}` }),
    says: () => {
      const written = writtenField(chain, field);
      const base = stepsOf(chain).list[step]!.name;
      const own = giverOf(chain, step, field);
      return (
        `This reads "${written}" of an object while the constructor of "${base}" runs, before ` +
        `"${own}" gives "${written}" a value: JavaScript ` +
        `${isPrivate ? 'throws a TypeError' : 'reads undefined'} there. ${moveTheCall(base, own)}` +
        `${isPrivate ? '' : `, or declare "${written}" in "${base}"`}.`
      );
    },
    saysThrough: throughVariable(chain, step, field),
  };
}

const lostValue = (name: string, above: Step, field: string): string =>
  `The object gets a value for "${field}" while "${above.name}" is built, and the declaration of ` +
  `"${field}" in "${name}" then sets it to undefined in JavaScript. Give "${field}" a value in ` +
  `that declaration, or set it after "super(...)" in the constructor of "${name}".`;

const setAgain = ({ cls, name }: Step, above: Step, field: string, isLost: boolean): Unset => ({
  unset: `${cls.decl.name}.${field}+`,
  says: () =>
    `This reads "${field}" while "${name}" is built, after its declaration of "${field}" ` +
    `set the field to undefined in JavaScript. Give "${field}" a value in that declaration.`,
  ...(isLost ? { saysAfter: () => lostValue(name, above, field) } : {}),
  isAgain: true,
});

const shapes = new WeakMap<readonly CollectedStruct[], Map<string, Shape>>();

function shapeAt({ chain }: ConstructionSite, step: number, object: string): Shape {
  const known = shapes.get(chain) ?? new Map<string, Shape>();
  shapes.set(chain, known);
  const key = `${object}:${step}`;
  const shape = known.get(key) ?? newShapeAt(chain, step, object);
  known.set(key, shape);
  return shape;
}

const ownNotYet = (
  chain: readonly CollectedStruct[],
  step: number,
  field: string,
  object: string,
): Unset => ({
  unset: `${object}.${field}=`,
  says: () => {
    const written = writtenField(chain, field);
    const { cls, name } = stepsOf(chain).list[step]!;
    return (
      `This reads "${written}" of an object while the constructor of "${name}" runs, before ` +
      `"${written}" has a value: JavaScript reads undefined there. ` +
      (declarationIn(cls, field)?.initializer !== undefined
        ? `Move the read below the declaration of "${written}".`
        : `Give "${written}" an initializer, or move the read below the assignment that sets it.`)
    );
  },
  saysThrough: throughVariable(chain, step, field),
  isOwn: true,
  onceSet: `${object}.${field}`,
});

const keptIn = new WeakMap<readonly CollectedStruct[], boolean>();

function newShapeAt(chain: readonly CollectedStruct[], step: number, object: string): Shape {
  const at = stepsOf(chain).list[step]!;
  const parts = declaredFieldsOf(chain[0]!)
    .filter((f) => !startsAbsent(f))
    .map(({ name }): readonly [string, Unset] => [
      name,
      at.known.has(name)
        ? ownNotYet(chain, step, name, object)
        : noValueYet(chain, step, name, object),
    ]);
  const level: readonly [string, Unset] = [
    CLASS_LEVEL,
    { unset: stepKey(chain, step), says: () => '' },
  ];
  const tag: readonly [string, Unset] = [OBJECT, { unset: object, says: () => '', isOwn: true }];
  return partsOf([
    ...parts,
    ...(step > 0 ? [level] : []),
    ...(keptIn.get(chain) === true ? [tag] : []),
  ]);
}

const withoutOwn = (part: Shape): Shape =>
  isUnset(part) ? mapReasons(part, (reason) => (reason.isOwn === true ? 'set' : reason)) : part;

const onlyOwn = (part: Shape): Shape =>
  isUnset(part) ? mapReasons(part, (reason) => (reason.isOwn === true ? reason : 'set')) : 'set';

const mayBeSet = (part: Shape, setEarly: ReadonlySet<string>): boolean =>
  !isUnset(part) || reasonsOf(part).some(({ unset, isOwn }) => !isOwn && setEarly.has(unset));

function isWrittenAbove(
  chain: readonly CollectedStruct[],
  step: number,
  from: number,
  field: string,
  written: ReadonlySet<string>,
): boolean {
  for (let above = step + 1; above <= from; above++)
    if (written.has(`${stepKey(chain, above)}.${field}`)) return true;
  return false;
}

function given(
  site: ConstructionSite,
  from: number,
  to: number,
  made: Shape,
  object: string,
  setEarly: ReadonlySet<string>,
): Shape {
  const at = shapeAt(site, to, object);
  const { list } = stepsOf(site.chain);
  let shape = mapParts(made, (part, name) =>
    isUnset(part)
      ? mapReasons(part, (reason) =>
          reason.isAgain === true || reason.isOwn === true ? reason : partOf(at, name),
        )
      : part,
  );
  for (let i = from - 1; i >= to; i--) {
    const step = list[i]!;
    const above = list[i + 1]!.known;
    for (const f of declaredFieldsOf(step.cls)) {
      const isLost = !startsAbsent(f) || isWrittenAbove(site.chain, i, from, f.name, setEarly);
      if (!above.has(f.name) && !isLost) continue;
      const declared = step.body && declarationInBody(step.body, f.name);
      if (!givesNoValue(declared) || !mayBeSet(partOf(made, f.name), setEarly)) continue;
      shape = withPart(shape, f.name, setAgain(step, list[i + 1]!, f.name, isLost));
    }
  }
  return withPart(shape, CLASS_LEVEL, partOf(at, CLASS_LEVEL));
}

function stepsOfStatements(
  f: FuncDecl,
  { chain, ownerLevel }: ConstructionSite,
): Map<Stmt, number> {
  const steps = stepsOf(chain);
  const ctor = classFunctionOf(f)?.node?.parent;
  const written =
    ctor !== undefined && isClassLikeDeclaration(ctor) ? steps.ofBody(ownerLevel, ctor) : -1;
  const ofBody = written < 0 ? steps.firstOf(ownerLevel) : written;
  let next = ofBody;
  const found = new Map<Stmt, number>();
  for (const s of [...f.body].reverse()) {
    const init = s.s === 'assign' ? initializerSiteOf(s.target) : undefined;
    const level = chain.findIndex((cls) => cls.decl.name === init?.owner);
    const step = init === undefined ? next : steps.ofBody(level, init.body);
    next = Math.max(next, step);
    found.set(s, step);
  }
  return found;
}

export function constructionRules(
  structs: readonly StructDecl[],
  kept: ReadonlySet<string>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ObjectRules & { readonly sayFound: () => void } {
  const fields = new Map(structs.map((s) => [s.name, s.fields.map((f) => f.name)]));
  const said = new Set<string>();
  const running = new Map<string, { chain: readonly CollectedStruct[]; step: number }>();
  const statements = new Map<FuncDecl, Map<Stmt, number>>();
  const found: { readonly reasons: readonly Unset[]; readonly at: SourceSpan | undefined }[] = [];
  const setFields = new Set<string>();
  const setEarly = new Set<string>();
  const say = (message: string, at: SourceSpan | undefined): void => {
    const key = `${at?.start}:${message}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push(diagnosticAtSpan(sourceFile, at, undefined, message, TS_CODES.CLASS_MEMBER));
  };
  return {
    fieldsOf: (struct) => fields.get(struct),
    startOf: (f, object) => {
      const site = siteOf(f);
      if (site === undefined) return undefined;
      const { chain, startLevel } = site;
      if (!keptIn.has(chain))
        keptIn.set(
          chain,
          chain.some(({ decl }) => kept.has(decl.name)),
        );
      const start = stepsOf(chain).lastOf(startLevel);
      for (let step = start; step > 0; step--) running.set(stepKey(chain, step), { chain, step });
      const shape = shapeAt(site, start, object);
      return shape === 'set' ? undefined : shape;
    },
    afterSuper: (caller, callee, made, object) => {
      const [to, from] = [siteOf(caller), siteOf(callee)];
      if (to === undefined || from === undefined) return made;
      const steps = stepsOf(to.chain);
      const entered = steps.lastOf(to.ownerLevel);
      if (from.chain === to.chain)
        return given(to, steps.firstOf(from.level), entered, made, object, setEarly);
      const level = to.chain.indexOf(from.chain[0]!);
      if (level < 0) return made;
      const left = steps.firstOf(level);
      const above = mapParts(shapeAt(to, left, object), (part) => withoutOwn(part));
      const kept = made === 'set' || isUnset(made) ? [] : [...made.parts];
      const shape = kept
        .map(([name, part]) => [name, onlyOwn(part)] as const)
        .filter(([, part]) => part !== 'set')
        .reduce((whole, [name, part]) => withPart(whole, name, part), above);
      return given(to, left, entered, shape, object, setEarly);
    },
    levelsOf: (f) => {
      const site = siteOf(f);
      if (site === undefined) return undefined;
      const steps = stepsOf(site.chain);
      return { level: steps.firstOf(site.level), startLevel: steps.lastOf(site.startLevel) };
    },
    levelAt: (f, s) => {
      const known = statements.get(f) ?? stepsOfStatements(f, siteOf(f)!);
      statements.set(f, known);
      return known.get(s)!;
    },
    stepTo: (f, made, from, to, object) =>
      to < from ? given(siteOf(f)!, from, to, made, object, setEarly) : made,
    finished: (made) => mapParts(made, (part) => withoutOwn(part)),
    isWhole: (caller, callee) => {
      const [to, from] = [siteOf(caller), siteOf(callee)];
      return from?.level === 0 && to?.chain.includes(from.chain[0]!) !== true;
    },
    changedAfter: (f, field, object) => {
      const { chain, ownerLevel } = siteOf(f)!;
      return (variable) => ({
        unset: `${object}.${field}~`,
        isStale: true,
        says: () => {
          const written = writtenField(chain, field);
          const owner = nameOf(chain[ownerLevel]!);
          return variable === undefined
            ? `This reads "${written}" of an object that one of its own fields kept while the ` +
                `constructor of "${owner}" ran, before it set "${written}". Set "${written}" ` +
                `before the field is given the object.`
            : `This reads "${written}" through "${variable}", which was given the object while the ` +
                `constructor of "${owner}" ran, before it set "${written}". Give "${variable}" ` +
                `the object after its construction.`;
        },
      });
    },
    noteWrite: ({ unset }, field) => void setEarly.add(`${unset}.${field}`),
    refuse: (reasons, at) => void found.push({ reasons, at }),
    noteSet: ({ unset, onceSet }) => {
      setEarly.add(unset);
      if (onceSet !== undefined) setFields.add(onceSet);
    },
    sayFound: () => {
      for (const { reasons, at } of found) {
        const holds = reasons.find(
          ({ onceSet }) => onceSet === undefined || setFields.has(onceSet),
        );
        if (holds !== undefined) say(holds.says(), at);
      }
    },
    refuseMember: (callee, on, at) => {
      const reached = partOf(on, CLASS_LEVEL);
      const cf = classFunctionOf(callee);
      if (!isUnset(reached) || cf?.member === undefined || !isPrivateName(cf.member)) return;
      const site = reasonsOf(reached)
        .map(({ unset }) => running.get(unset))
        .find((known) => known !== undefined);
      const declared = declaringClassOf(cf);
      if (site === undefined || declared === undefined) return;
      const { list, ofBody } = stepsOf(site.chain);
      const owner = ofBody(levelOfBody(site.chain, declared), declared);
      if (owner < 0 || owner >= site.step) return;
      const [base, own] = [list[site.step]!.name, list[owner]!.name];
      const says = (): string =>
        `This reaches "${cf.member}" of an object while the constructor of "${base}" runs, before ` +
        `"${own}" gives the object its private members: JavaScript throws a TypeError there. ` +
        `${moveTheCall(base, own)}.`;
      found.push({ reasons: [{ unset: reached.unset, says }], at });
    },
  };
}
