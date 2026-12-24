import type { SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isClassLikeDeclaration, isNumericLiteral } from 'typescript/ast/is';
import type { FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { levelOfBody } from '../class-names/class-bodies.js';
import { isPrivateName, writtenMemberName } from '../class-names/member-names.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import { moveTheCall } from '../lower/class-methods/early-fields.js';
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
import { optionalInner } from '../optional.js';
import type { CollectedStruct } from '../struct-model.js';
import { declaredFieldsOf } from '../tagged/hierarchy.js';
import {
  CLASS_LEVEL,
  isUnset,
  mapParts,
  partOf,
  partsOf,
  withPart,
  type Shape,
  type Unset,
} from './shape.js';
import type { SetFields } from './assigned-fields.js';
import { stepsOf, type Step } from './steps.js';
import type { ObjectRules } from './walk.js';

const siteOf = (f: FuncDecl): ConstructionSite | undefined => classFunctionOf(f)?.constructs;

const isOptionalField = (f: { type: ShaderType }): boolean => optionalInner(f.type) !== undefined;

function writtenField(chain: readonly CollectedStruct[], field: string): string {
  for (const cls of chain) {
    const declared = declarationIn(cls, field);
    if (declared !== undefined) return writtenMemberName(declared.name) ?? field;
  }
  return field;
}

const stepKey = (chain: readonly CollectedStruct[], step: number): string =>
  `${chain[0]!.decl.name}:${step}`;

const giverOf = (chain: readonly CollectedStruct[], step: number, field: string): string =>
  stepsOf(chain)
    .list.slice(0, step)
    .filter(({ known }) => known.has(field))
    .at(-1)!.name;

function startsAtZero(
  chain: readonly CollectedStruct[],
  field: string,
  setFields: SetFields,
): boolean {
  if (setFields.assigned.get(chain[0]!.decl.name)?.has(field) !== false) return false;
  const given = chain.flatMap(({ members }) =>
    (members?.fieldInits ?? []).filter((f) => f.name === field),
  );
  return given.every(
    ({ init }) =>
      init.kind === SyntaxKind.FalseKeyword || (isNumericLiteral(init) && Number(init.text) === 0),
  );
}

function noValueYet(chain: readonly CollectedStruct[], step: number, field: string): Unset {
  return {
    unset: `${stepKey(chain, step)}.${field}`,
    says: () => {
      const written = writtenField(chain, field);
      const base = stepsOf(chain).list[step]!.name;
      const own = giverOf(chain, step, field);
      const isPrivate = isPrivateName(written);
      return (
        `This reads "${written}" of an object while the constructor of "${base}" runs, before ` +
        `"${own}" gives "${written}" a value: JavaScript ` +
        `${isPrivate ? 'throws a TypeError' : 'reads undefined'} there. ${moveTheCall(base, own)}` +
        `${isPrivate ? '' : `, or declare "${written}" in "${base}"`}.`
      );
    },
  };
}

const setAgain = ({ cls, name }: Step, field: string): Unset => ({
  unset: `${cls.decl.name}.${field}+`,
  says: () =>
    `This reads "${field}" while "${name}" is built, after its declaration of "${field}" ` +
    `set the field to undefined in JavaScript. Give "${field}" a value in that declaration.`,
  isAgain: true,
});

const ownNotYet = (step: Step, chain: readonly CollectedStruct[], field: string): Unset => ({
  unset: `${step.cls.decl.name}.${field}=`,
  says: () => {
    const written = writtenField(chain, field);
    const declared = declarationIn(step.cls, field);
    return (
      `This reads "${written}" of an object while the constructor of "${step.name}" runs, before ` +
      `"${written}" has a value: JavaScript reads undefined there. ` +
      (declared?.initializer !== undefined
        ? `Move the read below the declaration of "${written}".`
        : `Give "${written}" an initializer, or move the read below the assignment that sets it.`)
    );
  },
  isOwn: true,
});

const shapes = new WeakMap<SetFields, Map<string, Shape>>();

function shapeAt({ chain }: ConstructionSite, step: number, setFields: SetFields): Shape {
  const known = shapes.get(setFields) ?? new Map<string, Shape>();
  shapes.set(setFields, known);
  const key = stepKey(chain, step);
  const shape = known.get(key) ?? newShapeAt(chain, step, setFields);
  known.set(key, shape);
  return shape;
}

function newShapeAt(chain: readonly CollectedStruct[], step: number, setFields: SetFields): Shape {
  const at = stepsOf(chain).list[step]!;
  const isSet = setFields.given.get(chain[0]!.decl.name);
  const parts: (readonly [string, Unset])[] = [];
  for (const f of declaredFieldsOf(chain[0]!)) {
    if (isOptionalField(f)) continue;
    const isOwn = at.known.has(f.name);
    if (isSet?.has(f.name) === false && (isOwn || !isPrivateName(writtenField(chain, f.name)))) {
      continue;
    }
    const unset = isOwn ? ownNotYet(at, chain, f.name) : noValueYet(chain, step, f.name);
    const isZero = startsAtZero(chain, f.name, setFields);
    parts.push([f.name, isZero ? { ...unset, startsAtZero: true } : unset]);
  }
  if (step > 0) parts.push([CLASS_LEVEL, { unset: stepKey(chain, step), says: () => '' }]);
  return partsOf(parts);
}

function given(
  site: ConstructionSite,
  from: number,
  to: number,
  made: Shape,
  setFields: SetFields,
): Shape {
  const at = shapeAt(site, to, setFields);
  const { list } = stepsOf(site.chain);
  let shape = mapParts(made, (part, name) =>
    isUnset(part) && part.isAgain !== true && part.isOwn !== true ? partOf(at, name) : part,
  );
  for (let i = from - 1; i >= to; i--) {
    const step = list[i]!;
    const above = list[i + 1]!.known;
    for (const f of declaredFieldsOf(step.cls)) {
      if (isOptionalField(f) && !above.has(f.name)) continue;
      const declared = step.body && declarationInBody(step.body, f.name);
      if (!givesNoValue(declared) || isUnset(partOf(made, f.name))) continue;
      shape = withPart(shape, f.name, setAgain(step, f.name));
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
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  setFields: SetFields,
): ObjectRules {
  const fields = new Map(structs.map((s) => [s.name, s.fields.map((f) => f.name)]));
  const said = new Set<string>();
  const running = new Map<string, { chain: readonly CollectedStruct[]; step: number }>();
  const statements = new Map<FuncDecl, Map<Stmt, number>>();
  const refuse: ObjectRules['refuse'] = (message, at) => {
    const key = `${at?.start}:${message}`;
    if (said.has(key)) return;
    said.add(key);
    diagnostics.push(diagnosticAtSpan(sourceFile, at, undefined, message, TS_CODES.CLASS_MEMBER));
  };
  return {
    fieldsOf: (struct) => fields.get(struct),
    startOf: (f) => {
      const site = siteOf(f);
      if (site === undefined) return undefined;
      const { chain, startLevel } = site;
      const start = stepsOf(chain).lastOf(startLevel);
      for (let step = start; step > 0; step--) running.set(stepKey(chain, step), { chain, step });
      const shape = shapeAt(site, start, setFields);
      return shape === 'set' ? undefined : shape;
    },
    afterSuper: (caller, callee, made) => {
      const [to, from] = [siteOf(caller), siteOf(callee)];
      if (to === undefined || from === undefined) return made;
      const steps = stepsOf(to.chain);
      const entered = steps.lastOf(to.ownerLevel);
      if (from.chain === to.chain)
        return given(to, steps.firstOf(from.level), entered, made, setFields);
      const level = to.chain.indexOf(from.chain[0]!);
      if (level < 0) return made;
      const left = steps.firstOf(level);
      const kept = mapParts(made, (part) => (isUnset(part) && part.isOwn === true ? part : 'set'));
      const shape = [...(kept === 'set' || isUnset(kept) ? [] : kept.parts)].reduce(
        (whole, [name, part]) => withPart(whole, name, part),
        mapParts(shapeAt(to, left, setFields), (part) =>
          isUnset(part) && part.isOwn === true ? 'set' : part,
        ),
      );
      return given(to, left, entered, shape, setFields);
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
    stepTo: (f, made, from, to) =>
      to < from ? given(siteOf(f)!, from, to, made, setFields) : made,
    keptIn: (variable, made) =>
      mapParts(made, (part, name) => {
        if (!isUnset(part) || name === CLASS_LEVEL) return part;
        const says = (): string =>
          `This reads "${name}" of the object that "${variable}" was given before its ` +
          `constructor gave "${name}" a value. "${variable}" holds the object as it was then, ` +
          `which is not supported yet. Assign "${variable}" after the construction.`;
        return { ...part, onceBuilt: part.startsAtZero ? 'set' : { ...part, says } };
      }),
    finished: (made) =>
      mapParts(made, (part) => (isUnset(part) && part.isOwn === true ? 'set' : part)),
    isWhole: (caller, callee) => {
      const [to, from] = [siteOf(caller), siteOf(callee)];
      return from?.level === 0 && to?.chain.includes(from.chain[0]!) !== true;
    },
    refuse,
    refuseMember: (callee, on, at) => {
      const reached = partOf(on, CLASS_LEVEL);
      const cf = classFunctionOf(callee);
      if (!isUnset(reached) || cf?.member === undefined || !isPrivateName(cf.member)) return;
      const site = running.get(reached.unset);
      const declared = declaringClassOf(cf);
      if (site === undefined || declared === undefined) return;
      const { list, ofBody } = stepsOf(site.chain);
      const owner = ofBody(levelOfBody(site.chain, declared), declared);
      if (owner < 0 || owner >= site.step) return;
      const [base, own] = [list[site.step]!.name, list[owner]!.name];
      refuse(
        `This reaches "${cf.member}" of an object while the constructor of "${base}" runs, before ` +
          `"${own}" gives the object its private members: JavaScript throws a TypeError there. ` +
          `${moveTheCall(base, own)}.`,
        at,
      );
    },
  };
}
