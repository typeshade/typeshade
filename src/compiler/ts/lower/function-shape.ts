import type { ShaderType } from '../../../core/ir/types.js';

/** What a function type says of the function a parameter takes, its types read where the call
 *  is lowered: inside a generic function's instance, under its type arguments. */
export interface FunctionShape {
  readonly params: readonly ShaderType[];
  /** Which parameters the type writes `x?: T` (change 0093): a call inside the body may omit
   *  each, and passes the absent value. A shape the compiler builds (an array method's
   *  callback) leaves it out: none of its parameters is omittable. */
  readonly omittable?: readonly boolean[];
  /** `void` takes a function of any return type, whose value is not used: TypeScript's rule.
   *  Undefined where the function's own return says what it returns: the function a fold like
   *  `zip` builds its elements with. */
  readonly ret: ShaderType | undefined;
  /** The type as written, for messages: `(x: f32) => f32`. */
  readonly text: string;
}
