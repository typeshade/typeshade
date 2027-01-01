import type { Decorator, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isDecorator,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isSourceFile,
} from 'typescript/ast/is';
import type { FuncDecl, OverrideDecl, WorkgroupShape } from '../../../../core/ir/nodes.js';
import { toWorkgroupShape } from '../../../../core/ir/workgroup.js';
import { overDefaultWorkgroupLimit, workgroupRangeNote } from '../workgroup-limits.js';
import { checkAttributeName } from '../../builtin-check.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { stageCallOfFunction } from '../../stage-call.js';
import { writtenDecoratorsOf } from '../../attribute-types.js';
import { pushDiag } from '../push-diag.js';
import { kernelWorkgroupOf, type ScopedConst, type KernelWorkgroupAttr } from './workgroup.js';
import {
  declarationSiteOf,
  declaredFunctionName,
  type DeclaredFunction,
} from '../declared-function.js';
import { isAssertion } from '../../syntax/wrapper.js';

export function parseStage(
  node: DeclaredFunction,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  consts: readonly ScopedConst[] = [],
  overrides: readonly OverrideDecl[] = [],
): {
  stage?: FuncDecl['stage'];
  workgroupShape?: WorkgroupShape | undefined;
  workgroupSizeOverrides?:
    readonly [string | undefined, string | undefined, string | undefined] | undefined;
  workgroupSizeExpressions?:
    readonly [string | undefined, string | undefined, string | undefined] | undefined;
  kernelWorkgroup?: KernelWorkgroupAttr | undefined;
  stageRefused?: true;
} {
  const decos = writtenDecoratorsOf(node);
  const isEntry = decos.some((d) => /^@(vertex|fragment|compute)\b/.test(d.getText(sourceFile)));
  let stage: FuncDecl['stage'] | undefined;
  let workgroupShape: WorkgroupShape | undefined;
  let kernelWorkgroup: KernelWorkgroupAttr | undefined;
  let workgroupSizeOverrides:
    [string | undefined, string | undefined, string | undefined] | undefined;
  let workgroupSizeExpressions:
    [string | undefined, string | undefined, string | undefined] | undefined;
  const readCompute = (args: readonly Expression[], anchor: Node): void => {
    stage = 'compute';
    workgroupShape = [64, 1, 1];
    if (args.length > 0) {
      const written = args.map((a) => a.getText(sourceFile)).join(', ');
      let arg: Expression = args[0]!;
      while (isParenthesizedExpression(arg) || isAssertion(arg) || isSatisfiesExpression(arg))
        arg = arg.expression;
      const shape = args.length === 1 && isArrayLiteralExpression(arg) ? arg : undefined;
      const values: number[] = [];
      const overrideNames: (string | undefined)[] = [];
      const expressions: (string | undefined)[] = [];
      for (const element of shape?.elements ?? []) {
        let valueExpr = element;
        while (
          isParenthesizedExpression(valueExpr) ||
          isAssertion(valueExpr) ||
          isSatisfiesExpression(valueExpr)
        )
          valueExpr = valueExpr.expression;
        if (isNumericLiteral(valueExpr)) {
          values.push(Number(valueExpr.text));
          overrideNames.push(undefined);
          expressions.push(undefined);
          continue;
        }
        if (isIdentifier(valueExpr)) {
          const name = valueExpr.text;
          const override = overrides.find((candidate) => candidate.name === name);
          const constant = consts.find((candidate) => candidate.name === name);
          const type = override?.type ?? constant?.type;
          const value = override?.default ?? constant?.cpuValue;
          if (
            type?.kind === 'scalar' &&
            (type.scalar === 'u32' || type.scalar === 'i32') &&
            typeof value === 'number' &&
            Number.isInteger(value) &&
            value > 0
          ) {
            values.push(value);
            overrideNames.push(override === undefined ? undefined : name);
            expressions.push(name);
            continue;
          }
        }
        values.push(NaN);
        overrideNames.push(undefined);
        expressions.push(undefined);
      }
      const sizes = shape === undefined ? undefined : values;
      const rangeNote = sizes && workgroupRangeNote(sizes, expressions, overrideNames);
      if (
        sizes === undefined ||
        sizes.length === 0 ||
        sizes.length > 3 ||
        sizes.some((n) => !Number.isInteger(n) || n < 1) ||
        rangeNote !== undefined
      ) {
        pushDiag(
          diagnostics,
          sourceFile,
          args[0]!,
          `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; ` +
            `"${written}" is not a workgroup shape${rangeNote ?? ''}.`,
          TS_CODES.WORKGROUP_ARG,
        );
      } else {
        workgroupShape = toWorkgroupShape(sizes as [number, number?, number?]);
        if (overrideNames.some((name) => name !== undefined))
          workgroupSizeOverrides = [overrideNames[0], overrideNames[1], overrideNames[2]];
        workgroupSizeExpressions = [expressions[0], expressions[1], expressions[2]];
        const over = overDefaultWorkgroupLimit(workgroupShape);
        if (over !== undefined) {
          diagnostics.push(
            makeDiagnostic(
              sourceFile,
              anchor,
              `compute workgroup shape [${sizes.join(', ')}] ${over}. WebGPU guarantees no ` +
                `more, so a device requested without raising that limit refuses the pipeline.`,
              TS_CODES.WORKGROUP_SHAPE,
              'warning',
            ),
          );
        }
      }
    }
  };
  const sc = stageCallOfFunction(node);
  if (sc !== undefined) {
    if (sc.callee === 'workgroup_size') kernelWorkgroup = kernelWorkgroupOf(sc.call, consts);
    else if (sc.callee === 'compute') readCompute(sc.size === undefined ? [] : [sc.size], sc.call);
    else stage = sc.callee;
  }
  let firstStage: string | undefined;
  let stageRefused = false;
  for (const d of decos) {
    const name = /^@(vertex|fragment|compute)\b/.exec(d.getText(sourceFile))?.[1];
    if (name === undefined) continue;
    if (firstStage === undefined) {
      firstStage = name;
      continue;
    }
    const message =
      `"@${name}" is a second stage attribute on "${declaredFunctionName(node)?.text ?? 'this function'}", ` +
      `after "@${firstStage}": an entry has exactly one stage, "@vertex", "@fragment" or ` +
      `"@compute([…])" (Rule 8.1).`;
    stageRefused = true;
    const start = d.getStart(sourceFile);
    if (!diagnostics.some((x) => x.start === start && x.message === message))
      diagnostics.push(makeDiagnostic(sourceFile, d, message, TS_CODES.ATTRIBUTE_NAME));
  }
  const refuseAttribute = (d: Decorator, message: string): void => {
    const start = d.getStart(sourceFile);
    if (!diagnostics.some((x) => x.start === start && x.message === message))
      diagnostics.push(makeDiagnostic(sourceFile, d, message, TS_CODES.ATTRIBUTE_NAME));
  };
  const refuseTypeArguments = (d: Decorator): boolean => {
    if (!isCallExpression(d.expression) || d.expression.typeArguments === undefined) return false;
    refuseAttribute(
      d,
      `"${d.getText(sourceFile)}" is not applied: an attribute is written "@name" or ` +
        `"@name(...)". Remove it.`,
    );
    return true;
  };
  const refuseArguments = (d: Decorator, name: 'vertex' | 'fragment'): void => {
    if (!isCallExpression(d.expression)) return;
    const args = d.expression.arguments;
    const written =
      args.length === 0
        ? ''
        : sourceFile.text.slice(args[0]!.getStart(sourceFile), args[args.length - 1]!.end);
    refuseAttribute(
      d,
      `"@${name}" takes no argument: write "@${name}" and delete "(${written})" (Rule 8.1).`,
    );
  };
  const furtherWorkgroups: Decorator[] = [];
  for (const d of decos) {
    const stageName = /^@(vertex|fragment|compute)\b/.exec(d.getText(sourceFile))?.[1];
    if (stageName !== undefined && stageName !== firstStage) continue;
    if (stageName !== undefined && stage !== undefined) continue;
    if (!isEntry && /^@workgroup_size\b/.test(d.getText(sourceFile))) {
      const typed = refuseTypeArguments(d);
      if (kernelWorkgroup === undefined) kernelWorkgroup = kernelWorkgroupOf(d, consts);
      else if (!typed && isDecorator(kernelWorkgroup.anchor)) furtherWorkgroups.push(d);
      continue;
    }
    checkAttributeName(
      diagnostics,
      sourceFile,
      d,
      isSourceFile(declarationSiteOf(node).parent) ? 'a function' : "a namespace's function",
    );
    const text = d.getText(sourceFile);
    if (/^@vertex\b/.test(text)) {
      stage = 'vertex';
      if (!refuseTypeArguments(d)) refuseArguments(d, 'vertex');
    } else if (/^@fragment\b/.test(text)) {
      stage = 'fragment';
      if (!refuseTypeArguments(d)) refuseArguments(d, 'fragment');
    } else if (/^@compute\b/.test(text)) {
      refuseTypeArguments(d);
      readCompute(isCallExpression(d.expression) ? d.expression.arguments : [], d);
    }
  }
  return {
    stage,
    ...(stageRefused ? { stageRefused: true as const } : {}),
    workgroupShape,
    workgroupSizeOverrides,
    workgroupSizeExpressions,
    kernelWorkgroup:
      kernelWorkgroup !== undefined && furtherWorkgroups.length > 0
        ? { ...kernelWorkgroup, further: furtherWorkgroups }
        : kernelWorkgroup,
  };
}
