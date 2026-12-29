import { SyntaxKind } from 'typescript/ast';
import type {
  EnumDeclaration,
  EnumMember,
  Expression,
  Identifier,
  Node,
  SourceFile,
} from 'typescript/ast';
import { isEnumMember, isIdentifier, isStringLiteralLikeNode, isTypeNode } from 'typescript/ast/is';
import type { ConstDecl } from '../../../core/ir/nodes.js';
import { i32T } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { LoweringScope, refuseModuleName, type Binding } from '../context.js';
import { declarationOf, isValueRead } from '../lower/closures.js';
import { recordModuleConstant } from '../abstract-const/module-constants.js';
import { foldConstValue } from '../loop-bound/fold-const.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { declaredCallIn } from '../module-names.js';
import { constantNameOf } from '../joined-names/constants.js';

const memberName = (member: EnumMember): string => (member.name as Identifier).text;

const valueOf = (scope: LoweringScope, member: EnumMember): Binding | undefined => {
  const owner = member.parent as EnumDeclaration;
  return scope.resolveModuleValue(constantNameOf(owner, memberName(member)));
};

function membersRead(initializer: Expression): readonly EnumMember[] {
  const read = new Set<EnumMember>();
  const visit = (node: Node): void => {
    if (isTypeNode(node)) return;
    if (isIdentifier(node) && isValueRead(node)) {
      const declared = declarationOf(node);
      if (declared !== undefined && isEnumMember(declared)) read.add(declared);
    }
    node.forEachChild(visit);
  };
  visit(initializer);
  return [...read];
}

export function collectEnum(
  stmt: EnumDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  out: ConstDecl[],
): void {
  const owner = stmt.name.text;
  if (stmt.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        stmt.name,
        `"declare enum ${owner}" has no members to emit; declare the enum in this file.`,
        TS_CODES.TOP_LEVEL,
      ),
    );
    return;
  }
  let next = 0;
  for (const member of stmt.members) {
    if (!isIdentifier(member.name)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          member.name,
          `Enum member "${owner}.${member.name.getText(sourceFile)}" must be a simple name.`,
          TS_CODES.TOP_LEVEL,
        ),
      );
      continue;
    }
    const shown = `${owner}.${member.name.text}`;
    const name = constantNameOf(stmt, member.name.text);
    let value = next;
    if (member.initializer !== undefined) {
      const notComputable = makeDiagnostic(
        sourceFile,
        member,
        `Enum member "${shown}" needs a value this can compute: a whole number, or ` +
          `arithmetic over numbers and members declared before it.`,
        TS_CODES.TYPE_MISMATCH,
      );
      if (isStringLiteralLikeNode(member.initializer)) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            member,
            `Enum member "${shown}" has a string value, which no GPU type holds. A numeric ` +
              `enum member is an i32 constant; give it a number, or drop the value and take ` +
              `the position.`,
            TS_CODES.TYPE_MISMATCH,
          ),
        );
        continue;
      }
      if (declaredCallIn(member.initializer, sourceFile) !== undefined) {
        diagnostics.push(notComputable);
        refuseModuleName(sourceFile, name);
        continue;
      }
      const read = membersRead(member.initializer);
      const unread = read.filter((m) => valueOf(scope, m) === undefined);
      if (unread.length > 0) {
        if (unread.some((m) => m.pos >= member.pos)) diagnostics.push(notComputable);
        refuseModuleName(sourceFile, name);
        continue;
      }
      scope.push();
      for (const m of read) scope.defineAlias(memberName(m), valueOf(scope, m)!);
      const init = scope.lower.expression(member.initializer, sourceFile, scope, diagnostics);
      const folded = init === undefined ? undefined : foldConstValue(init, scope);
      scope.pop();
      if (!init) continue;
      if (typeof folded !== 'number' || !Number.isInteger(folded)) {
        diagnostics.push(notComputable);
        continue;
      }
      value = folded;
    }
    if (value < -2147483648 || value > 2147483647) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          member,
          `Enum member "${shown}" is ${value}, which is outside an i32's [-2147483648, 2147483647].`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
      continue;
    }
    next = value + 1;
    if (scope.hasInCurrent(name)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          member.name,
          `Enum member "${shown}" collides with "${name}", which the file already declares.`,
          TS_CODES.DUPLICATE_SYMBOL,
        ),
      );
      continue;
    }
    const constant = recordModuleConstant(sourceFile, name, {
      untypedInteger: value,
    });
    scope.define({
      kind: 'module',
      name,
      type: i32T,
      mutable: false,
      constValue: value,
      ...constant,
    });
    scope.recordDeclaration(sourceFile, member.name, {
      name,
      kind: 'const',
      type: i32T,
    });
    out.push({ name, type: i32T, wgslValue: value, cpuValue: value });
  }
}
