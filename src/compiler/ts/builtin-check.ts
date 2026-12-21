import { logicalTypeKey as typeKey } from './optional.js';
import type { Decorator, Node, SourceFile, StringLiteralLikeNode } from 'typescript/ast';
import {
  canHaveModifiers,
  isCallExpression,
  isConstructorDeclaration,
  isDecorator,
  isFunctionLike,
  isIdentifier,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';
import {
  WGSL_BUILTIN_NAMES,
  WGSL_BUILTIN_TYPES,
  type FixedTypeBuiltinName,
  type WgslBuiltinName,
} from '../../core/sot.js';
import { type ShaderType } from '../../core/ir/types.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { authorTypeText } from './context.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import { MAX_CLIP_DISTANCES, MAX_LOCATION, locationRefusal } from './attribute-types.js';
import { unknownNameSentence } from './unknown-names.js';
import { unreadDecoratorSite, unreadDecoratorRefusal } from './builtin-check/unread-site.js';

export type BuiltinStage = 'vertex' | 'fragment' | 'compute';

export const ATTRIBUTE_NAMES: readonly string[] = [
  'vertex',
  'fragment',
  'compute',
  'builtin',
  'location',
  // Why: `@interpolate` and `@invariant` pass through to WGSL and become qualifiers on GLSL ES
  // 3.00; `@blend_src` derives `dualSourceBlending` and fails the module closed on GLSL, which
  // has no second source.
  'interpolate',
  'invariant',
  'blend_src',
];

export const REMOVED_QUALIFIER_NAMES: readonly string[] = ['inout', 'out'];

const INTERPOLATE_TYPES: Readonly<Record<string, readonly string[]>> = {
  perspective: ['center', 'centroid', 'sample'],
  linear: ['center', 'centroid', 'sample'],
  flat: ['first', 'either'],
};

export function interpolateDecoratorArg(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  decorators: readonly Decorator[],
): string | undefined {
  for (const d of decorators) {
    if (!isCallExpression(d.expression)) continue;
    if (!isIdentifier(d.expression.expression)) continue;
    if (d.expression.expression.text !== 'interpolate') continue;
    const raw = d.expression.arguments.map((a) =>
      isStringLiteral(a) || isNoSubstitutionTemplateLiteral(a) ? a.text : undefined,
    );
    const [type, sampling] = raw;
    if (type === undefined || raw.length > 2 || (raw.length === 2 && sampling === undefined)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          d,
          `interpolate takes a type, and optionally a sampling, as strings: ` +
            `{ interpolate: "flat" } or { interpolate: ["linear", "centroid"] }.`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    const samplings = INTERPOLATE_TYPES[type];
    if (samplings === undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          d,
          `interpolate type "${type}" is not one WGSL has: ` +
            `${Object.keys(INTERPOLATE_TYPES).join(', ')}.`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    if (sampling !== undefined && !samplings.includes(sampling)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          d,
          `interpolate type "${type}" takes the sampling ${samplings.join(' or ')}, ` +
            `not "${sampling}".`,
          TS_CODES.ATTRIBUTE_NAME,
        ),
      );
      return undefined;
    }
    return sampling === undefined ? `@interpolate(${type})` : `@interpolate(${type}, ${sampling})`;
  }
  return undefined;
}

export function hasInvariantDecorator(decorators: readonly Decorator[]): boolean {
  return decorators.some((d) => isIdentifier(d.expression) && d.expression.text === 'invariant');
}

const RECOGNIZED_BUT_UNAPPLIED_ATTRIBUTE_NAMES: readonly string[] = ['std140', 'align'];

export type AttributeSite =
  | 'a struct field'
  | 'a class'
  | 'a function'
  | "a namespace's function"
  | 'a parameter'
  | 'a parameter of a function that is not an entry'
  | 'a declaration'
  | 'a local function'
  | 'a static field'
  | 'a constructor'
  | 'an overload signature'
  | 'an abstract member'
  | 'a mixin'
  | 'a class expression'
  | 'a local class'
  | 'an index signature';

const SITE_ATTRIBUTES: Readonly<Partial<Record<AttributeSite, readonly string[]>>> = {
  'a function': ['vertex', 'fragment', 'compute'],
  "a namespace's function": ['vertex', 'fragment', 'compute'],
  'a parameter': ['builtin', 'location', 'interpolate', 'invariant'],
  'a struct field': ['builtin', 'location', 'interpolate', 'invariant', 'blend_src'],
};

export const STAGE_ATTRIBUTES: readonly string[] = ['vertex', 'fragment', 'compute'];

export const STD140_NOT_APPLIED =
  '"@std140" is not applied: WGSL lays out a struct by its own rules, which reflect() ' +
  'reports. Remove it.';

const BINDING_SLOT_REASON =
  "is WGSL's attribute, and is not applied: reflect() reports the group and slot each " +
  'binding gets. Remove it, and read the slot from reflect() on the host.';

export const WGSL_MEMBER_ATTRIBUTES: readonly string[] = ['size', 'align'];

export const WGSL_ATTRIBUTES_ELSEWHERE: ReadonlyMap<string, string> = new Map(
  Object.entries({
    workgroup_size:
      '"@workgroup_size" is WGSL\'s attribute, written here as @compute\'s argument: ' +
      '@compute([64]) or @compute([8, 8]); on a kernel function, @workgroup_size([n]).',
    size:
      '"@size" is WGSL\'s attribute, and is not applied: a field takes the size WGSL\'s layout ' +
      'gives its type, which reflect() reports. Add a field where you need padding.',
    group: `"@group" ${BINDING_SLOT_REASON}`,
    binding: `"@binding" ${BINDING_SLOT_REASON}`,
    id:
      '"@id" is WGSL\'s attribute, and is not applied: the host sets an override by its name, ' +
      'which reflect() lists. Remove it.',
    must_use:
      '"@must_use" is WGSL\'s attribute, and is not applied: a call\'s result is not checked ' +
      'for use. Remove it.',
    diagnostic:
      '"@diagnostic(…)" is not a decorator the compiler reads (Rule 6.7). Delete it: the ' +
      'compiler rewrites each implicit-LOD sample or derivative it can reach (Rule 8.5) and ' +
      'reports each other one with TS8052 and the reason. "tshc migrate" deletes it.',
    subgroup_size:
      '"@subgroup_size" is WGSL\'s attribute, and is not applied: a compute entry runs at the ' +
      'subgroup size the device chooses. Remove it.',
  }),
);

const ATTRIBUTE_TARGET: Readonly<Record<string, string>> = {
  vertex: 'an entry function',
  fragment: 'an entry function',
  compute: 'an entry function',
  builtin: "an entry's input or output",
  location: "an entry's input or output",
  interpolate: "an entry's input or output",
  invariant: "an entry's input or output",
  blend_src: "a field of a fragment entry's output",
};

function isRemovedQualifierOnParameter(d: Decorator): boolean {
  const name = attributeNameOf(d);
  return (
    name !== undefined &&
    REMOVED_QUALIFIER_NAMES.includes(name) &&
    isParameterDeclaration(d.parent) &&
    isFunctionLike(d.parent.parent)
  );
}

export function attributeNameOf(decorator: Decorator): string | undefined {
  if (isIdentifier(decorator.expression)) return decorator.expression.text;
  if (isCallExpression(decorator.expression) && isIdentifier(decorator.expression.expression)) {
    return decorator.expression.expression.text;
  }
  return undefined;
}

export type BuiltinDirection = 'input' | 'output';

export function readIoAttributes(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  decorators: readonly Decorator[],
): {
  readonly builtin?: { readonly name: string; readonly argNode: StringLiteralLikeNode } | undefined;
  readonly location?: number | undefined;
  readonly invalid: boolean;
} {
  let builtin: { name: string; argNode: StringLiteralLikeNode } | undefined;
  let location: number | undefined;
  let invalid = false;
  for (const d of decorators) {
    const name = attributeNameOf(d);
    if (name !== 'builtin' && name !== 'location') continue;
    const args = isCallExpression(d.expression) ? d.expression.arguments : [];
    const arg = args[0];
    if (args.length === 1 && arg !== undefined) {
      if (name === 'builtin' && (isStringLiteral(arg) || isNoSubstitutionTemplateLiteral(arg))) {
        builtin ??= { name: arg.text, argNode: arg };
        continue;
      }
      if (name === 'location' && isNumericLiteral(arg)) {
        const value = Number(arg.text);
        if (Number.isInteger(value) && value >= 0 && value <= MAX_LOCATION) {
          location ??= value;
          continue;
        }
      }
    }
    invalid = true;
    const message =
      name === 'builtin'
        ? '@builtin takes one name as a string: @builtin("position").'
        : locationRefusal(arg);
    const diagnostic = makeDiagnostic(
      sourceFile,
      d,
      message,
      name === 'builtin' ? TS_CODES.BUILTIN_NAME : TS_CODES.ATTRIBUTE_NAME,
    );
    if (
      !diagnostics.some(
        (error) =>
          error.fileName === diagnostic.fileName &&
          error.start === diagnostic.start &&
          error.length === diagnostic.length &&
          error.code === diagnostic.code &&
          error.message === diagnostic.message,
      )
    ) {
      diagnostics.push(diagnostic);
    }
  }
  return { builtin, location, invalid };
}

function isWgslBuiltinName(name: string): name is WgslBuiltinName {
  return (WGSL_BUILTIN_NAMES as readonly string[]).includes(name);
}

export function checkBuiltinName(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  name: string,
): boolean {
  if (isWgslBuiltinName(name)) return true;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      unknownNameSentence(
        `Unknown builtin "${name}".`,
        name,
        [WGSL_BUILTIN_NAMES],
        `Supported names: ${WGSL_BUILTIN_NAMES.join(', ')}.`,
      ),
      TS_CODES.BUILTIN_NAME,
    ),
  );
  return false;
}

export const BUILTIN_STAGE_RULES: Readonly<
  Record<string, readonly { readonly stage: BuiltinStage; readonly direction: BuiltinDirection }[]>
> = {
  vertex_index: [{ stage: 'vertex', direction: 'input' }],
  instance_index: [{ stage: 'vertex', direction: 'input' }],
  position: [
    { stage: 'vertex', direction: 'output' },
    { stage: 'fragment', direction: 'input' },
  ],
  front_facing: [{ stage: 'fragment', direction: 'input' }],
  sample_index: [{ stage: 'fragment', direction: 'input' }],
  sample_mask: [
    { stage: 'fragment', direction: 'input' },
    { stage: 'fragment', direction: 'output' },
  ],
  frag_depth: [{ stage: 'fragment', direction: 'output' }],
  clip_distances: [{ stage: 'vertex', direction: 'output' }],
  primitive_index: [{ stage: 'fragment', direction: 'input' }],
  local_invocation_id: [{ stage: 'compute', direction: 'input' }],
  local_invocation_index: [{ stage: 'compute', direction: 'input' }],
  global_invocation_id: [{ stage: 'compute', direction: 'input' }],
  workgroup_id: [{ stage: 'compute', direction: 'input' }],
  num_workgroups: [{ stage: 'compute', direction: 'input' }],
  // Why: WGSL's built-in value table makes the subgroup pair a fragment input as well as a
  // compute one.
  subgroup_invocation_id: [
    { stage: 'compute', direction: 'input' },
    { stage: 'fragment', direction: 'input' },
  ],
  subgroup_size: [
    { stage: 'compute', direction: 'input' },
    { stage: 'fragment', direction: 'input' },
  ],
  subgroup_id: [{ stage: 'compute', direction: 'input' }],
  num_subgroups: [{ stage: 'compute', direction: 'input' }],
};

export function checkBuiltinType(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  name: string,
  type: ShaderType,
): void {
  const fixed = WGSL_BUILTIN_TYPES[name as FixedTypeBuiltinName] as ShaderType | undefined;
  if (fixed !== undefined) {
    if (typeKey(fixed) !== typeKey(type)) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          node,
          `Builtin "${name}" is "${authorTypeText(fixed)}"; this declares it "${authorTypeText(type)}".`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
    }
    return;
  }
  if (name !== 'clip_distances') return;
  const shown = authorTypeText(type);
  const ok =
    type.kind === 'array' &&
    type.elem.kind === 'scalar' &&
    type.elem.scalar === 'f32' &&
    type.size !== undefined &&
    type.size >= 1 &&
    type.size <= MAX_CLIP_DISTANCES;
  if (ok) return;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `Builtin "clip_distances" is "${shown}"; WGSL gives it array<f32, N> with N from 1 to ` +
        `${String(MAX_CLIP_DISTANCES)}.`,
      TS_CODES.TYPE_MISMATCH,
    ),
  );
}

export function checkBuiltinStage(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  name: string,
  stage: BuiltinStage,
  direction: BuiltinDirection,
): void {
  const rules = BUILTIN_STAGE_RULES[name];
  if (!rules || rules.length === 0) return;
  if (rules.some((r) => r.stage === stage && r.direction === direction)) return;
  const allowed = rules.map((r) => `${r.stage} ${r.direction}`).join(' or ');
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `Builtin "${name}" is not a valid ${stage} ${direction}; it is a ${allowed}.`,
      TS_CODES.BUILTIN_STAGE,
    ),
  );
}

export function checkAttributeName(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  decorator: Decorator,
  site: AttributeSite,
): boolean {
  const refusal = attributeRefusal(decorator, sourceFile, site);
  if (refusal === undefined) return false;
  const { message } = refusal;
  const start = decorator.getStart(sourceFile);
  const on = decorator.parent;
  if (
    on !== undefined &&
    isParameterDeclaration(on) &&
    on.parent !== undefined &&
    isConstructorDeclaration(on.parent) &&
    isParameterPropertyDeclaration(on, on.parent) &&
    diagnostics.some(
      (d) =>
        d.code === TS_CODES.CLASS_MEMBER &&
        d.category === 'error' &&
        d.fileName === sourceFile.fileName &&
        d.start === start &&
        d.length === decorator.getEnd() - start,
    )
  ) {
    return false;
  }
  if (!diagnostics.some((d) => d.start === start && d.message === message))
    diagnostics.push(makeDiagnostic(sourceFile, decorator, message, TS_CODES.ATTRIBUTE_NAME));
  return refusal.unknownName === true;
}

function attributeRefusal(
  decorator: Decorator,
  sourceFile: SourceFile,
  site: AttributeSite,
): { message: string; unknownName?: true } | undefined {
  const name = attributeNameOf(decorator);
  if (name === undefined) {
    return {
      message:
        `"${decorator.getText(sourceFile)}" is not applied: an attribute is written "@name" or ` +
        `"@name(...)". Remove it.`,
    };
  }
  if (isRemovedQualifierOnParameter(decorator)) return undefined;
  if (ATTRIBUTE_NAMES.includes(name)) {
    if (SITE_ATTRIBUTES[site]?.includes(name) === true) return undefined;
    if (site === 'a class' && STAGE_ATTRIBUTES.includes(name)) return undefined;
    return { message: misplacedAttribute(name, site) };
  }
  if (
    RECOGNIZED_BUT_UNAPPLIED_ATTRIBUTE_NAMES.includes(name) &&
    (site === 'a class' || (name === 'align' && site === 'a struct field'))
  ) {
    return undefined;
  }
  if (name === 'std140') return { message: STD140_NOT_APPLIED };
  const elsewhere = wgslAttributeSentence(name, site);
  return elsewhere === undefined
    ? { message: unknownAttribute(name), unknownName: true }
    : { message: elsewhere };
}

export function misplacedAttribute(
  name: string,
  site: AttributeSite,
  implementation?: AttributeSite,
): string {
  const remedy =
    implementation !== undefined && SITE_ATTRIBUTES[implementation]?.includes(name) === true
      ? 'Write it on the implementation.'
      : 'Remove it.';
  return `"@${name}" does not apply to ${site}: it marks ${ATTRIBUTE_TARGET[name]}. ${remedy}`;
}

export function wgslAttributeSentence(name: string, site: AttributeSite): string | undefined {
  if (WGSL_MEMBER_ATTRIBUTES.includes(name) && site !== 'a struct field') {
    return `"@${name}" is WGSL's attribute for a struct field, not ${site}. Remove it.`;
  }
  return WGSL_ATTRIBUTES_ELSEWHERE.get(name);
}

export function unknownAttribute(name: string): string {
  const listed = ATTRIBUTE_NAMES.flatMap((n) => (n === 'compute' ? [n, 'workgroup_size'] : [n]));
  const supported = `Supported attributes: ${listed.map((n) => `@${n}`).join(', ')}.`;
  return unknownNameSentence(`Unknown attribute "@${name}".`, name, [listed], supported, '@');
}

export function checkDeclarationDecorators(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
): void {
  const visit = (node: Node): void => {
    const site = unreadDecoratorSite(node);
    if (site !== undefined && canHaveModifiers(node)) {
      for (const d of node.modifiers ?? []) {
        if (isDecorator(d) && !isRemovedQualifierOnParameter(d))
          diagnostics.push(unreadDecoratorRefusal(sourceFile, d, site));
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
}
