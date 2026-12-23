import { describe, expect, it } from "bun:test";
import type {
  Expr,
  FuncDecl,
  ModuleDecl,
  ShaderType,
  Stmt,
} from "../../ir/index.js";
import { boolT, f32T, i32T, vec2fT } from "../../ir/types.js";
import { compileModule } from "../../oracle.js";
import { algebraicSimplify } from "./algebraic.js";
import { memberFold } from "./member-fold.js";
import { optimizeAt } from "./optimize.js";

const lit = (value: number, type: ShaderType = f32T): Expr => ({
  op: "lit",
  type,
  value,
});
const ref = (name: string, type: ShaderType = f32T): Expr => ({
  op: "varref",
  type,
  name,
});
const param = (name: string, type: ShaderType = f32T): Expr => ({
  op: "param",
  type,
  name,
});
type Bop = Extract<Expr, { op: "binop" }>["bop"];
const bin = (bop: Bop, a: Expr, b: Expr): Expr => ({
  op: "binop",
  type: a.type,
  bop,
  a,
  b,
});
const ret = (expr: Expr): Stmt => ({ s: "return", expr });

const countsThenReturns = (name: string, type: ShaderType): FuncDecl => ({
  name,
  params: [{ name: "k", type }],
  ret: type,
  body: [
    { s: "assign", target: ref("count"), expr: bin("+", ref("count"), lit(1)) },
    ret(param("k", type)),
  ],
});
const writesGlobal = countsThenReturns("writesGlobal", f32T);
const writesGlobalInt = countsThenReturns("writesGlobalInt", i32T);
const writesArgument: FuncDecl = {
  name: "writesArgument",
  params: [{ name: "m", type: f32T, mode: "inout" }],
  ret: f32T,
  body: [
    { s: "assign", target: param("m"), expr: bin("+", param("m"), lit(1)) },
    ret(lit(2)),
  ],
};
const callOf = (declRef: FuncDecl, arg: Expr): Expr => ({
  op: "call",
  type: declRef.ret,
  fn: declRef.name,
  args: [arg],
  declRef,
});

const global = (): Expr => callOf(writesGlobal, lit(2));
const argument = (): Expr => callOf(writesArgument, ref("local"));
const int = (): Expr => callOf(writesGlobalInt, lit(2, i32T));

const pair: ShaderType = { kind: "struct", name: "Pair" };
const field = (
  type: ShaderType,
  args: readonly Expr[],
  name: string,
): Expr => ({
  op: "member",
  type: f32T,
  base: { op: "construct", type, args },
  field: name,
});
const sameArms = (tested: Expr, arm: () => Expr): Expr => ({
  op: "select",
  type: f32T,
  cond: { op: "compare", type: boolT, cop: ">", a: tested, b: lit(0) },
  ifTrue: arm(),
  ifFalse: arm(),
});

const programOf = (value: Expr): ModuleDecl => ({
  consts: [],
  bindings: [],
  structs: [
    {
      name: "Pair",
      fields: [
        { name: "a", type: f32T },
        { name: "b", type: f32T },
      ],
    },
  ],
  vars: [{ name: "count", space: "private", type: f32T }],
  funcs: [
    writesGlobal,
    writesGlobalInt,
    writesArgument,
    {
      name: "k",
      params: [{ name: "x", type: f32T }],
      ret: f32T,
      body: [
        { s: "assign", target: ref("count"), expr: lit(0) },
        { s: "var", name: "local", type: f32T, init: lit(0) },
        {
          s: "let",
          name: "value",
          expr:
            value.type === i32T
              ? { op: "call", type: f32T, fn: "f32", args: [value] }
              : value,
        },
        ret(
          bin(
            "+",
            bin("+", ref("value", f32T), bin("*", ref("count"), lit(100))),
            bin("*", ref("local"), lit(1000)),
          ),
        ),
      ],
    },
  ],
});
const valueOf = (m: ModuleDecl): unknown => compileModule(m).fns.k!(7);

describe("a call that writes stays when a fold does not need its value (#2962)", () => {
  const folds: readonly [form: string, value: () => Expr, expected: number][] =
    [
      [
        "vec2(global, x).y",
        () => field(vec2fT, [global(), param("x")], "y"),
        107,
      ],
      [
        "vec2(argument, x).y",
        () => field(vec2fT, [argument(), param("x")], "y"),
        1007,
      ],
      [
        "Pair(x, global).a",
        () => field(pair, [param("x"), global()], "a"),
        107,
      ],
      [
        "Pair(x, argument).a",
        () => field(pair, [param("x"), argument()], "a"),
        1007,
      ],
      ["i * 0", () => bin("*", int(), lit(0, i32T)), 100],
      ["0 * i", () => bin("*", lit(0, i32T), int()), 100],
      ["i & 0", () => bin("&", int(), lit(0, i32T)), 100],
      ["0 & i", () => bin("&", lit(0, i32T), int()), 100],
      ["i % 1", () => bin("%", int(), lit(1, i32T)), 100],
      ["i - i", () => bin("-", int(), int()), 200],
      ["i ^ i", () => bin("^", int(), int()), 200],
      ["i & i", () => bin("&", int(), int()), 202],
      ["i | i", () => bin("|", int(), int()), 202],
      ["global > 0 ? x : x", () => sameArms(global(), () => param("x")), 107],
      [
        "argument > 0 ? x : x",
        () => sameArms(argument(), () => param("x")),
        1007,
      ],
      ["x > 0 ? global : global", () => sameArms(param("x"), global), 102],
      [
        "x > 0 ? argument : argument",
        () => sameArms(param("x"), argument),
        1002,
      ],
    ];

  for (const [form, value, expected] of folds)
    it(form, () => {
      const m = programOf(value());
      expect(valueOf(m)).toBe(expected);
      expect(valueOf(memberFold(m))).toBe(expected);
      expect(valueOf(algebraicSimplify(m))).toBe(expected);
      for (const level of ["O1", "O2"] as const)
        expect(valueOf(optimizeAt(m, level))).toBe(expected);
    });
});
