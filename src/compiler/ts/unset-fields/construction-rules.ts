import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, StructDecl } from '../../../core/ir/nodes.js';
import { isPrivateName, writtenMemberName } from '../class-names/member-names.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import { fieldOwner, moveTheCall, nameOf } from '../lower/class-methods/early-fields.js';
import { initializedBy, isInitializer } from '../lower/class-methods/construction-marks.js';
import { declarationIn, isDeclaredWithoutValue } from '../lower/class-methods/field-declaration.js';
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
import type { ObjectRules } from './walk.js';

const siteOf = (f: FuncDecl): ConstructionSite | undefined => classFunctionOf(f)?.constructs;

const fieldNamesOf = (cls: CollectedStruct): readonly string[] =>
  declaredFieldsOf(cls)
    .filter((f) => optionalInner(f.type) === undefined)
    .map((f) => f.name);

function writtenField(chain: readonly CollectedStruct[], field: string): string {
  for (const cls of chain) {
    const declared = declarationIn(cls, field);
    if (declared !== undefined) return writtenMemberName(declared.name) ?? field;
  }
  return field;
}

const levelKey = (chain: readonly CollectedStruct[], level: number): string =>
  `${chain[0]!.decl.name}:${level}`;

function noValueYet(chain: readonly CollectedStruct[], level: number, field: string): Unset {
  const written = writtenField(chain, field);
  const base = nameOf(chain[level]!);
  const own = nameOf(fieldOwner(chain, level, field));
  const isPrivate = isPrivateName(written);
  return {
    unset: `${levelKey(chain, level)}.${field}`,
    says:
      `This reads "${written}" of an object while the constructor of "${base}" runs, before ` +
      `"${own}" gives "${written}" a value: JavaScript ` +
      `${isPrivate ? 'throws a TypeError' : 'reads undefined'} there. ${moveTheCall(base, own)}` +
      `${isPrivate ? '' : `, or declare "${written}" in "${base}"`}.`,
  };
}

const setAgain = (cls: CollectedStruct, field: string): Unset => ({
  unset: `${cls.decl.name}.${field}+`,
  says:
    `This reads "${field}" while "${nameOf(cls)}" is built, after its declaration of "${field}" ` +
    `set the field to undefined in JavaScript. Give "${field}" a value in that declaration.`,
  isAgain: true,
});

function shapeAt({ chain }: ConstructionSite, level: number): Shape {
  if (level === 0) return 'set';
  const known = new Set(declaredFieldsOf(chain[level]!).map((f) => f.name));
  const early = fieldNamesOf(chain[0]!).filter((f) => !known.has(f));
  return partsOf([
    ...early.map((f) => [f, noValueYet(chain, level, f)] as const),
    [CLASS_LEVEL, { unset: levelKey(chain, level), says: '' }],
  ]);
}

function given(site: ConstructionSite, from: number, to: number, made: Shape): Shape {
  const at = shapeAt(site, to);
  let shape = mapParts(made, (part, name) =>
    isUnset(part) && part.isAgain !== true && !isUnset(partOf(at, name)) ? 'set' : part,
  );
  for (let level = from - 1; level >= to; level--) {
    const cls = site.chain[level]!;
    const above = new Set(declaredFieldsOf(site.chain[level + 1]!).map((f) => f.name));
    const optional = declaredFieldsOf(cls).filter((f) => optionalInner(f.type) !== undefined);
    const again = optional.map((f) => f.name).filter((f) => above.has(f));
    for (const field of [...fieldNamesOf(cls), ...again]) {
      if (!isDeclaredWithoutValue(cls, field) || isUnset(partOf(made, field))) continue;
      shape = withPart(shape, field, setAgain(cls, field));
    }
  }
  return withPart(shape, CLASS_LEVEL, partOf(at, CLASS_LEVEL));
}

export function constructionRules(
  structs: readonly StructDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ObjectRules {
  const fields = new Map(structs.map((s) => [s.name, s.fields.map((f) => f.name)]));
  const said = new Set<string>();
  const levels = new Map<string, { chain: readonly CollectedStruct[]; level: number }>();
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
      if (site === undefined || site.startLevel === 0) return undefined;
      const { chain, startLevel } = site;
      for (let level = startLevel; level > 0; level--) {
        levels.set(levelKey(chain, level), { chain, level });
      }
      return shapeAt(site, startLevel);
    },
    afterSuper: (caller, callee, made) => {
      const [to, from] = [siteOf(caller), siteOf(callee)];
      if (to === undefined || from === undefined) return made;
      if (from.chain === to.chain) return given(to, from.level, to.ownerLevel, made);
      const level = to.chain.indexOf(from.chain[0]!);
      return level < 0 ? made : given(to, level, to.ownerLevel, shapeAt(to, level));
    },
    levelsOf: siteOf,
    levelAt: (f, s) => {
      const site = siteOf(f)!;
      if (s.s !== 'assign' || !isInitializer(s.target)) return site.ownerLevel;
      const cls = initializedBy(s.target);
      const level = site.chain.findIndex((c) => c.classNode === cls);
      return level < 0 ? site.startLevel : level;
    },
    stepTo: (f, made, from, to) => (to < from ? given(siteOf(f)!, from, to, made) : made),
    refuse,
    refuseMember: (callee, on, at) => {
      const reached = partOf(on, CLASS_LEVEL);
      const cf = classFunctionOf(callee);
      if (!isUnset(reached) || cf?.member === undefined || !isPrivateName(cf.member)) return;
      const running = levels.get(reached.unset);
      const declared = declaringClassOf(cf);
      if (running === undefined || declared === undefined) return;
      const { chain, level } = running;
      const owner = chain.findIndex((cls) => cls.classNode === declared);
      if (owner < 0 || owner >= level) return;
      const [base, own] = [nameOf(chain[level]!), nameOf(chain[owner]!)];
      refuse(
        `This reaches "${cf.member}" of an object while the constructor of "${base}" runs, before ` +
          `"${own}" gives the object its private members: JavaScript throws a TypeError there. ` +
          `${moveTheCall(base, own)}.`,
        at,
      );
    },
  };
}
