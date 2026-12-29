import type { Diagnostic } from 'typescript/sync';
import { usesDecoratedForm } from '../../compiler/ts/decorated-form.js';
import {
  isGpuLeftOperand,
  isGpuRightOperand,
  isGpuBinaryOperand,
  isGpuMaskOperation,
} from './gpu-brand.js';
import type { DiagnosticFilterRule, DiagnosticFilterContext } from './types.js';
import {
  isGpuArithmeticAssignment,
  isGpuArithmeticArgument,
  isGpuArithmeticListElement,
  isGpuArithmeticOverloadCall,
} from './gpu-arithmetic.js';
import { isTypeParameterCall } from './overload-fit.js';
import {
  isGpuComparisonOfOneShape,
  isGpuAssertionOfOneShape,
  isLostBrandElement,
} from './erased-value.js';
import { isDiscardEndedBody } from './discard-ending.js';
import { isNumericSuffixAt, isNumericSuffixName } from '../../compiler/ts/numeric-suffix.js';
import { ruleCodeOf } from './rule-code.js';
import { spanOfCheckerDiagnostic } from './spans.js';
import {
  isAttributeOnTopLevelFunction,
  isDecoratorOnTopLevelFunctionParameter,
  isQualifierOnModuleFunction,
  isArraySizeValueTypeArgument,
  isFieldLiteralOfClass,
  isFieldLiteralArgumentOfClass,
  isRemovedCallCallbackParameter,
  isPhonyAssignmentTarget,
  isLostBrandMember,
  isNullableImplicitReturn,
  isUnannotatedParameter,
  isNameOfClassDeclaration,
} from './filter-predicates.js';

const TS_DIAGNOSTIC_FILTERS: readonly DiagnosticFilterRule[] = [
  {
    code: 7006,
    reason:
      'A parameter that writes no type or writes `number` is inferred from its uses and from the ' +
      "calls (Rule 4.6, change 0159), so the compiler accepts it and TypeScript's implicit-any " +
      'report is the same form.',
    when: isUnannotatedParameter,
  },
  {
    code: 2322,
    reason: 'A bare return in a nullable result yields its absent value (0099 D3).',
    when: isNullableImplicitReturn,
  },
  {
    code: 2366,
    reason: 'Fall-through in a nullable result yields its absent value (0099 D3).',
    when: isNullableImplicitReturn,
  },
  {
    code: 2366,
    reason:
      'A path that ends in "discard" leaves the function as a return does (Rules 7.10, 12.7).',
    when: isDiscardEndedBody,
  },
  {
    code: 2355,
    reason: 'A body whose every path ends in "discard" has no return to write (Rules 7.10, 12.7).',
    when: isDiscardEndedBody,
  },
  {
    code: 1206,
    reason:
      "A stage attribute, @vertex, @fragment or @compute([…]), or @workgroup_size([n]), on a top-level or a namespace's " +
      "function declaration is the language's form of an entry (Rules 1.8 and 8.1, change 0130), in every file: " +
      'TypeScript parses it and keeps references, rename and completion inside it, and the compiler checks its name and ' +
      'extents (TS8028, TS8037). Legacy decorators forbid a function declaration as a target, and no compiler option relaxes that.',
    when: isAttributeOnTopLevelFunction,
  },
  {
    code: 1206,
    reason:
      "A parameter qualifier, @inout or @out, on a parameter of a top-level or a namespace's " +
      'function is removed (change 0142), and the compiler refuses it with TS8073 at the ' +
      "decorator, so TypeScript's grammar report is the same mistake. Legacy decorators forbid " +
      "a function's parameter as a target, and no compiler option relaxes that.",
    when: isQualifierOnModuleFunction,
  },
  {
    code: 1206,
    reason:
      "In a file that still writes the decorated form of change 0111, @builtin/@location on a top-level or a namespace's " +
      "function's parameters are the grammar the migration release still reads, and the compiler warns on each (TS8028); " +
      'the editor hides TS1206 there only while compile() warns (Rule 6.6, change 0130).',
    when: (context, diagnostic) =>
      usesDecoratedForm(context.sourceFile) &&
      isDecoratorOnTopLevelFunctionParameter(context, diagnostic),
  },
  {
    code: 2749,
    reason:
      'TypeShade permits an integer module constant or override identifier as the second ' +
      'argument of `array<T, N>`; the compiler validates and lowers that value position.',
    when: isArraySizeValueTypeArgument,
  },
  {
    code: 2362,
    reason:
      'Arithmetic on a vector or matrix is the language: `v * s`, `c.rgb * 0.5`, `m * v`, ' +
      '`v *= 2.`. The ambient lib brands those types so a `vec3` and a `vec2` stay distinct, ' +
      'and a branded object type is not a `number` to this check, which no compiler option ' +
      'relaxes. Dropped only when the operand this code points at is one of those branded ' +
      'types, or an operation on one whose type TypeScript erased (`(a < b)` in `(a < b) * m`), ' +
      'so `1 * "x"` and the string in `v * "x"` stay red. Issue #21, design doc §6.',
    when: isGpuLeftOperand,
  },
  {
    code: 2363,
    reason: 'TS2362 for the right-hand operand (`m * v`, `2. * v`), filtered the same way.',
    when: isGpuRightOperand,
  },
  {
    code: 2365,
    reason:
      'The same arithmetic seen from the operator instead of from one operand (`a + b` on two ' +
      'vectors reports this, not TS2362). Dropped when the operator is arithmetic or bitwise ' +
      "and either operand is a branded vector or matrix; the compiler's own TYPE_MISMATCH " +
      'stays the authority on which shapes combine, so a real `vec3(1.) + vec2(1.)` is ' +
      'reported once, by `TS8003`, instead of twice. A comparison draws this code only when its ' +
      'operands really do not compare, which the compiler reports too, so that one is a ' +
      "mistake, not a false positive, and the merge keeps the compiler's report of it.",
    when: isGpuBinaryOperand,
  },
  {
    code: 2447,
    reason:
      "`&` and `|` on two `bool`s are WGSL's logical and and or, which do not short-circuit, " +
      'and on two masks, `(a < b) & (c < d)` (a comparison of vectors is a `bool` vector to the ' +
      'compiler and a `boolean` to TypeScript), its componentwise and and or; the `&&` and `||` ' +
      'suggested instead take a scalar `bool` only. Both are dropped whatever their operands, ' +
      'and the projection types the `bool` result. WGSL has no `^` on a bool or a vector of ' +
      'bools, nor a compound form of the three: those are dropped when an operand is a vector ' +
      "and the compiler's refusal stands, and on two scalar booleans the merge keeps that " +
      'refusal in place of this code.',
    when: isGpuMaskOperation,
  },
  {
    code: 2322,
    reason:
      'The knock-on of the three above: an operation on a vector is typed `number`, and a ' +
      'comparison `boolean`, so the `vec3` or `vec3b` return, local, field or assignment ' +
      'target it flows into looks unassignable. Dropped only when the target is a branded ' +
      'vector or matrix AND the value is one too or applies such an operation to one ' +
      '(`ERASING_OPERATORS`), so `let n: f32 = v` (a scalar target) still reports.',
    when: isGpuArithmeticAssignment,
  },
  {
    code: 2322,
    reason:
      'An object literal of a class that declares methods, as TS2741, TS2739 or TS2740: the ' +
      "class's value is its fields (Rule 6.9), and its methods are functions of the module, so " +
      'a literal that names every field is the value. Dropped only when each member TypeScript ' +
      'finds missing is a method or an accessor.',
    when: isFieldLiteralOfClass,
  },
  {
    code: 2345,
    reason:
      'The TS2322 rule for an object literal of a class that declares methods, at a call ' +
      "(Rule 6.9): the argument names every field, and the class's methods are functions of the " +
      'module. Dropped only when each member TypeScript finds missing is a method or an ' +
      'accessor and each field the literal gives fits its declared type.',
    when: isFieldLiteralArgumentOfClass,
  },
  {
    code: 2345,
    reason:
      'The TS2322 case at a call: an argument position that wants a vector or matrix, handed ' +
      'the `number` vector arithmetic produces. Dropped when the argument does that arithmetic ' +
      'and the SHAPE it would have produced is one the parameter there accepts (resolved ' +
      'through the checker; when an overloaded ambient constructor matched no overload, when ' +
      'SOME overload accepts that shape), or when the parameter type is inferred from the ' +
      "arguments and another argument's arithmetic, of exactly this argument's shape, " +
      'poisoned that inference (`dot(a * 2., b)` on two vec3 reports the good `b`). Every ' +
      'other argument has to fit its own position too, since TypeScript reports only the first ' +
      'argument that fails: `dot(a * 2., b)` and `cross(a * 2., b)` with a vec2 `b` keep ' +
      'reporting, as the ambient math functions have no argument check in the front end. ' +
      'Arithmetic is required either way, so `vec4(1., a)`, `f(1.)` and `f(x)` with `x: f32` ' +
      'still report. Still hidden, because TypeScript stopped at the argument this rule ' +
      'dropped: a later argument wrong in a way that is not a vector shape. Issue #43.',
    when: isGpuArithmeticArgument,
  },
  {
    code: 2322,
    reason:
      'An element of a list passed as an argument that applies a vector operation to a vector is ' +
      "that vector for the compiler, so TypeScript's `number` does not stand. Only the element whose " +
      'own shape is the shape of its slot is dropped, so a wrong sibling keeps its own sentence ' +
      '(Rules 12.4, 12.7).',
    when: isGpuArithmeticListElement,
  },
  {
    code: 2769,
    reason:
      'The TS2345 case at an OVERLOADED callee ("No overload matches this call"). TypeScript ' +
      'reports the specific argument error only when a single candidate has the arity of the ' +
      'call, which is why the ambient vector constructors report TS2345 while the math ' +
      'functions, whose overloads all share one arity, report this instead. Dropped when the ' +
      'call does vector or matrix arithmetic somewhere and SOME overload accepts every ' +
      "argument once that arithmetic's shape is put back, which is the whole-signature form " +
      'of the TS2345 rule above: `mix(a, b * 0.5, t)` fits `mix(vec3, vec3, number)` and goes, ' +
      'while `mix(a * 0.5, b, c)` with a vec2 `c` fits no overload and keeps reporting. The ' +
      'rule reads both spans this code arrives on, the argument one when the FIRST argument ' +
      'failed and the callee one when a later argument did (`max(a, b * 2.)` reports on ' +
      '`max`). Issue #43, and the twins corpus measurement in design doc §6.',
    when: isGpuArithmeticOverloadCall,
  },
  ...[2345, 2769].map((code): DiagnosticFilterRule => ({
    code,
    reason:
      'A builtin or a function handed a value of a type parameter whose constraint is numeric, ' +
      'or arithmetic on one (Rule 12.7). Dropped only when some overload takes every member of ' +
      'the constraint in place of the parameter, so `cross(f, f)` with `T extends f32 | vec2` ' +
      'stays.',
    when: isTypeParameterCall,
  })),
  {
    code: 2367,
    reason:
      'The comparison of two vectors, or of two matrices, one of which is an operation that ' +
      'TypeScript typed as a `number` (`(v * 2.) === q`). Dropped only when both sides have ' +
      'the one shape, so a comparison of two sizes keeps the report beside the ' +
      "compiler's own refusal.",
    when: isGpuComparisonOfOneShape,
  },
  {
    code: 2352,
    reason:
      'A cast `(v * 2.) as vec3` of an operation that TypeScript typed as a `number`, to the ' +
      'vector or matrix shape that the operation has. Dropped only when the stated shape is ' +
      "the operand's, so a cast to another shape keeps the report beside the compiler's " +
      'refusal of `as`.',
    when: isGpuAssertionOfOneShape,
  },
  {
    code: 1360,
    reason: 'TS2352 for `satisfies`, filtered the same way.',
    when: isGpuAssertionOfOneShape,
  },
  {
    code: 7053,
    reason:
      'An index of a vector whose type an operation erased (`(v * 2.)[0]`), with a number. ' +
      'The compiler checks every index (TS8003 `Cannot index f32.`), so a real mistake is ' +
      'reported once. A matrix, and an index that is no number, keep this code.',
    when: isLostBrandElement,
  },
  {
    code: 2304,
    reason:
      "`_ = f(x)` is WGSL's phony assignment, which the compiler lowers as the call with its " +
      'result dropped (surface §19, §52), and `_` names no value for the ambient library to ' +
      'declare: it is not a WGSL, ECMAScript or §9.3 name (`surface-names.test.ts`), and ' +
      'Rule 3.2 refuses it as an author name. Dropped only on the `_` of the statement form, or of the initializer or the incrementor of a `for`, ' +
      "the compiler reads as phony, so `_ = a + 1.` keeps the compiler's one refusal and a `_` " +
      'read as a value keeps this code.',
    when: isPhonyAssignmentTarget,
  },
  {
    code: 7006,
    reason:
      'A callback handed to a removed name (`none(xs, p)`, `sum`) or to the array fold of `any` ' +
      'or `all` (change 0112) has no contextual type, because the ambient library no longer ' +
      "declares those shapes. The compiler's refusal names the spelling that replaces the call " +
      "(`xs.some(p)`), so TypeScript's \"implicitly has an 'any' type\" on the callback is a " +
      'second report of the same mistake and is dropped.',
    when: isRemovedCallCallbackParameter,
  },
  {
    code: 2339,
    reason:
      'A swizzle of a vector whose type an operation erased, in place (`(n * 2.).xy`, ' +
      '`(a < b).x`) or through a name declared from one that the projection could not type, ' +
      'because the compiler refused the declaration. The front end checks every swizzle and ' +
      'names a bad one (`TS8022 .w out of range on vec3`), so it is the authority and a ' +
      'real mistake is reported once. A value TypeScript still types as a vector keeps this ' +
      'code, and so does a matrix.',
    when: isLostBrandMember,
  },
  ...[1351, 1005, 2304, 2451, 7005].map((code): DiagnosticFilterRule => ({
    code,
    reason:
      'A type suffix on a number (`1u`, `1.0f`) is refused once, by the compiler, with the number ' +
      'to write (Rules 5.1, 12.5, 12.7). TypeScript reads the suffix as an identifier that follows ' +
      'the literal and reports it as a parse error, an unknown name or, after `const u = 2u`, ' +
      'a second declarator named `u`.',
    when: (context, diagnostic) => {
      const start = diagnostic.pos;
      if (isNumericSuffixAt(context.sourceFile, start)) return true;
      if (code !== 2451 && code !== 7005) return false;
      const name = context.sourceFile.text.slice(start, diagnostic.end);
      return isNumericSuffixName(context.sourceFile, name);
    },
  })),
  {
    code: 2454,
    reason:
      "The compiler reads a local before its assignment itself, by TypeScript's rule, and " +
      'reports TS8075 where it does (Rule 7.6, proposal 0043). A module variable may be declared with ' +
      'no initializer, and it then starts at zero on every target (surface §24), where ' +
      "TypeScript 5.7 and later report every read. So TypeScript's TS2454 is dropped, and the " +
      "compiler's TS8075 is the one report.",
    when: () => true,
  },
  {
    code: 1210,
    reason:
      'A class named `eval` or `arguments` is the file’s, as an enum, a namespace or a type of ' +
      'the name is, and the compiler takes it. TypeScript 5.6 bound the name without a report; ' +
      '7.1 reports TS1210 on the name, with no option that turns it off (change 0198), so the ' +
      'report on a class declaration’s own name is dropped. A parameter or a local of the name ' +
      'in a class keeps TS1210, under the compiler’s TS8068.',
    when: isNameOfClassDeclaration,
  },
];

export function isFiltered(context: DiagnosticFilterContext, diagnostic: Diagnostic): boolean {
  const code = ruleCodeOf(context, {
    code: diagnostic.code,
    span: spanOfCheckerDiagnostic(diagnostic),
  });
  return TS_DIAGNOSTIC_FILTERS.some((rule) => rule.code === code && rule.when(context, diagnostic));
}
