import type {
  AccessorDeclaration,
  ClassElement,
  ClassLikeDeclaration,
  ConstructorDeclaration,
  Node,
} from 'typescript/ast';
import type { StructField } from '../../../core/ir/nodes.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import type { FieldInit, PrivateField, RestrictedField } from '../struct-model.js';
import { abstractRefusal } from './abstract-checks.js';
import { a, writtenOwner } from './class-wording.js';
import type { CollectionState } from './collection-state.js';
import { classDiag, diag } from './diagnostics.js';
import type { ClassMethod } from '../struct-model.js';

type MemberKind = 'field' | 'method' | 'accessor';

export class ClassBuild {
  readonly fields: StructField[] = [];
  readonly methods: ClassMethod[] = [];
  readonly accessors: AccessorDeclaration[] = [];
  readonly fieldInits: FieldInit[] = [];
  readonly paramProps: FieldInit[] = [];
  readonly privateFields = new Map<string, PrivateField>();
  readonly withheld = new Set<string>();
  readonly readonlyFields = new Map<string, ClassLikeDeclaration>();
  readonly restrictedFields = new Map<string, RestrictedField>();
  readonly withheldFunctions = new Set<string>();
  readonly refused = new Set<string>();
  ctor: ConstructorDeclaration | undefined;
  staticFunctions = 0;
  staticFields = 0;
  sentences = 0;
  private readonly functionNames = new Map<string, string>();
  private readonly fieldNames = new Map<string, string>();
  private readonly kinds = new Map<string, MemberKind>();
  readonly staticFieldNames = new Map<string, string>();

  constructor(
    readonly state: CollectionState,
    readonly structName: string,
    readonly shownName: string,
  ) {}

  sayOnce(at: Node, message: string): void {
    const { said, diagnostics, sourceFile } = this.state;
    if (said.has(at)) return;
    said.add(at);
    this.sentences++;
    diagnostics.push(classDiag(sourceFile, at, message));
  }

  ownerOf(member: ClassElement): string {
    return writtenOwner(member.parent as ClassLikeDeclaration);
  }

  shownMember(member: ClassElement, name: string, half?: 'get' | 'set'): string {
    const kind = `${isStaticMember(member) ? 'static ' : ''}${half ? `${half}ter ` : ''}`;
    return `${kind === '' ? '' : `the ${kind}`}"${this.ownerOf(member)}.${name}"`;
  }

  claimFunction(suffix: string, shownAs: string, at: Node, twice: string): boolean {
    const prior = this.functionNames.get(suffix);
    if (prior === undefined) {
      this.functionNames.set(suffix, shownAs);
      return true;
    }
    this.withheldFunctions.add(suffix);
    this.refused.add(suffix);
    this.sayOnce(
      at,
      prior === shownAs
        ? twice
        : `${prior.replace(/^the/, 'The')} and ${shownAs} would be emitted under one ` +
            `name. Rename one of them.`,
    );
    return false;
  }

  withholdAbstract(member: ClassElement, name: string): void {
    if (abstractRefusal(member, name)?.withhold === true) {
      this.refused.add(emittedMemberName(name));
    }
  }

  claimField(written: string, at: Node): boolean {
    const emitted = emittedMemberName(written);
    const prior = this.fieldNames.get(emitted);
    if (prior === undefined) {
      this.fieldNames.set(emitted, written);
      return true;
    }
    this.withheld.add(emitted);
    const shownName = this.shownName;
    this.state.diagnostics.push(
      diag(
        this.state.sourceFile,
        at,
        prior === written
          ? `Field "${written}" is declared twice on "${shownName}"; a struct has one ` +
              `member of a name.`
          : `"${shownName}" declares "${prior}" and "${written}", which would both be the ` +
              `struct member "${emitted}": a private name is emitted without its "#". ` +
              `Rename one of them.`,
      ),
    );
    return false;
  }

  claimKind(key: string, kind: MemberKind, at: Node, written: string): boolean {
    const prior = this.kinds.get(key);
    if (prior === undefined || prior === kind) {
      this.kinds.set(key, kind);
      return true;
    }
    this.state.diagnostics.push(
      classDiag(
        this.state.sourceFile,
        at,
        `"${this.structName}.${written}" is declared as ${a(prior)} and as ${a(kind)}; a class ` +
          `member has one kind. Rename one of them.`,
      ),
    );
    return false;
  }
}
