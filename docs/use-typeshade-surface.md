# `"use typeshade"` language surface

Status: **on `main`** as of `2605a27` (PR #5 squash). Design freeze for layout / entry / data types.
Does not replace `docs/use-typeshade-plan.md` (IR phases 0–22). This document is the **author-facing grammar**.
`fn()` remains the IR equality oracle. Product code uses `"use typeshade"`.

North star: TypeScript syntax only where the TS parser already accepts it. No preprocessor. No second IR.

```
type Camera = { … }                             value struct (or interface, or class)
interface VsOut { pos: builtin<"position"> }    entry I/O struct, the attribute in the type
declare const camera: uniform<T>                resource slot (host fills)
declare const pixels: storage<T, "read_write">  resource slot, writable
@compute([64]) export function k(…)             entry
@vertex export function vs(…)                   entry (and @fragment)
```

GPU has three things. The grammar has three places.

| GPU              | TypeShade                                      | Where the attribute is written                          |
|------------------|------------------------------------------------|---------------------------------------------------------|
| Buffer / UBO     | `declare const` + `uniform<T>` / `storage<T, A>` | In the type; a decorator is refused                     |
| Value layout     | `class`, `interface` or `type` alias           | In the field's type, when one is written: `builtin<"position">`, `location<0, vec2>`; `@align` on a class field |
| Shader stage     | top-level function declaration                 | Before the declaration, `@vertex`, `@fragment`, `@compute([64])` |

Do not put an entry method on a class. Do not use a class as a bind group.

---

## 1. Resources — `declare`

Host-owned. No initializer. Slot index = source order of `declare` in the file within the group;
an imported file keeps its places (§68). Every resource
is declared `const`, and a storage binding says in its TYPE how the shader may touch it.

**The access mode is inferred** (Rule 6.2, change 0114, S3). A `storage<T>` binding that some
entry writes (an assignment, a mutating method, an atomic builtin, or a write through a function or
a reference parameter) is `var<storage, read_write>`, and every other one is `var<storage, read>`.
A write in a function that no entry reaches does not count: it draws no `TS8005`, and a function
that no entry reaches and that writes such a binding is not emitted (change 0114, Amendment A17).
`storage<readonly T[]>` promises that nothing writes the binding, and a write is refused. A
second type argument is still accepted: `"read_write"` keeps `var<storage, read_write>` and
`"read"` keeps `var<storage, read>`, the two words being WGSL's own enumerants, written as string
literal types the way a storage texture writes its own (§33). Change 0114, decision D3, removes
the `"read_write"` argument in S4 and does not name `"read"`. A vertex entry that reads a
binding declared `"read_write"` is refused, written or not (§7, change 0114, Amendment A17). A uniform buffer is read-only in
WGSL, so `uniform<T>` takes one type argument and has no mode to ask for.

```ts
"use typeshade";

interface Camera {
  view: vec4;
  fov: f32;
}

declare const camera: uniform<Camera>;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;

@compute([64, 1, 1])
export function k(gid: builtin<"global_invocation_id">): void {
  dst[gid.x] = src[gid.x] * camera.fov;
}
```

**What it emits.** The three declarations are the three WGSL `var`s, in source order:

```wgsl
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> src: array<f32>;
@group(0) @binding(2) var<storage, read_write> dst: array<f32>;
```

`module.bindings` and `reflect()` carry the same mode: `{ space: "storage", access: "read" }`
for `src` and `{ space: "storage", access: "read_write" }` for `dst`, and a uniform binding has
no `access` field at all.

| Declaration | Space | Access | Emitted |
|-------------|-------|--------|---------|
| `declare const x: uniform<T>` | uniform | read | `var<uniform> x: T;` |
| `declare const x: storage<T>` | storage | inferred | `var<storage, read> x: T;` when no entry writes `x`, else `var<storage, read_write> x: T;`. A write in a function that no entry reaches does not count: it draws no `TS8005`, and a function that no entry reaches and that writes such a binding is not emitted (Rule 6.2, change 0114, Amendment A17) |
| `declare const x: storage<T, "read">` | storage | read | `var<storage, read> x: T;`; a write is `TS8005` |
| `declare const x: storage<T, "read_write">` | storage | read_write | `var<storage, read_write> x: T;`; a vertex entry that reads `x` is `TS8099`, written or not (Rule 6.2, change 0114, Amendment A17) |
| `declare const x: storage<f32[]>`, `storage<Array<f32>>` | storage | inferred | as `storage<array<f32>>` (§20, change 0114) |
| `declare const x: storage<readonly f32[]>`, `storage<ReadonlyArray<f32>>` | storage | read | `readonly` promises that nothing writes `x`, and a write is `TS8005` (§20, change 0114) |
| `declare const x: extern<T>` | none | read | no declaration: the host's shader text declares `x` (§79, change 0209) |
| `declare const x: T` | illegal | space required | `TS8099` |
| `declare let x: storage<T>` | illegal | the mode is a type argument | `TS8099` |
| `declare let x: uniform<T>` | illegal | a uniform is read-only | `TS8099` |
| `declare const x: storage<T, "write">` | illegal | a buffer has no write-only mode | `TS8002` |
| `declare const x: uniform<T, A>` | illegal | a uniform has no mode | `TS8002` |

**What each refusal says.** Every sentence below names the line to write instead, and the
refused declaration is still COLLECTED, so the one sentence is not buried under an
`Unknown identifier` at every use of the name.

- `declare let counts: storage<array<u32>>` — `TS8099`,
  `"counts" is a storage binding, and a binding is declared const: write "declare const counts: storage<array<u32>, "read_write">". A storage binding's access mode is its second type argument, not the declaration keyword.`
  The binding recovers as `read_write`, because a `let` author wanted to write.
- `declare let gain: uniform<f32>` — `TS8099`,
  `"gain" is a uniform binding, and a binding is declared const: write "declare const gain: uniform<f32>". A uniform buffer is read-only, so there is no writable form of it to ask for.`
- `declare const dst: storage<array<f32>, "write">` — `TS8002`,
  `storage<T, Access> Access is "read" or "read_write"; got "write". A storage BUFFER has no write-only mode; that is a storage texture's, texture_storage_2d<Format, "write">.`
  The binding recovers as `read_write`, because recovering as `read` would make the author's own
  write a second refusal on the same program.
- `declare const cam: uniform<Camera, "read">` — `TS8002`,
  `uniform<T> takes one type argument. A uniform buffer is read-only, so it has no access mode to write.`
- A write to a `"read"` binding — `TS8005`,
  `Cannot assign to "src" — it is a read-only resource. Write "declare const src: storage<array<f32>, "read_write">" to write to it.`
  A `uniform` gets the same first clause and no remedy: there is no writable uniform.
  The remedy names the form the file uses and the type as an AUTHOR spells it: a call-form
  binding is answered with `Write "const src = storage<array<f32>, "read_write">()" to write to
  it.`, and a vector, a matrix or an emulated double is named `vec4`, `mat2x3`, `vec2f64` and
  not by the compiler's internal key (`vec4<f32>`). `vec4<f32>` is also a spelling an author may
  write (change 0155), and the editor takes it. `src.length = 2` gets no remedy at all, because it is
  `TS8018` under either mode.

**The editor says the same thing.** The ambient library resolves `uniform<T>` and `storage<T, "read">`
to `ReadView<T>`, one mapped type that makes every field, lane and index signature `readonly`
all the way down, and resolves `storage<T>` and `storage<T, "read_write">` to `T` itself; a
`readonly` value type is refused by its own type. So `src[0] = 1.` is
TS2542 and `camera.fov = 1.` is TS2540 as they are typed, before `compile()` is called, while
`dst[0] = 1.` stays clean. A bad access word is TS2344 and a second type argument on a
`uniform` is TS2314, from the declaration's own constraint. Reading is untouched: a struct
copied out of a read array, `length(p.offset)`, `.length` on a read array and a method on a
class-typed read binding all behave exactly as before. §49 has the row for row.

A decorator on a declaration is refused, `TS8028`, because nothing reads one there:
`@group(2) @binding(5) declare const u: uniform<U>` does not move the slot, which is the source
order above (the group is written `group<G, T>`, §1) and which `reflect()` hands the host, and the sentence says so:
`"@group" is WGSL's attribute, and is not applied: write the group as a type, "declare const obj: group<1, uniform<Obj>>". reflect() reports the group and slot each binding gets.` (`@binding` keeps the sentence "Remove it, and read the slot from reflect() on the host.")
`@id(7)` on an override is refused the same way, since the host sets an override by its name.

Two bindings on one group and slot are an error that names both; only the call form below can
name its slot.

Sketch form still exists and occupies the same slot sequence, and takes the access mode in the
same place:

```ts
const scale = uniform<f32>();
const xs = storage<f32, "read_write">();
```

The `{ access: "read_write" }` option it once took is gone: writing it is `TS8099`,
`The { access } option is gone: a storage binding's access mode is its second type argument. Write "const ys = storage<array<f32, 4>, "read_write">({ binding: 3 })".`
The word it names is the author's own only when the author's own is one of the two: an option
that asked for something else is answered with `"read_write"`, never echoed back into a line
the next compile would refuse. On a `uniform`, which has no access mode to move anywhere, the
sentence is its own:
`The { access } option is gone, and a uniform buffer is read-only: it has no access mode to ask for. Write "const cam = uniform<f32>({ binding: 3 })".`
The editor refuses the option too, `TS2353 Object literal may only specify known properties, and 'access' does not exist in type '{ group?: number; binding?: number; }'`:
`uniform` and `storage` declare the slot they take (a binding number, a group and a binding, or
`{ group, binding }`), which they did not before — every call form that named its slot was
`TS2554 Expected 0 arguments, but got 1` in the editor on a program the compiler accepts, the
line this very refusal quotes included.
Each number is a whole-number literal from 0 to 2147483647, the largest `i32`, as `G` is in
`group<G, T>`. Any other is `TS8028`, which names the part and a line that compiles:
`The group of "a" must be a whole-number literal from 0 to 2147483647, the largest i32. Write "const a = uniform<A>({ group: 1 })".`

Product code should use `declare`. A `declare` binding is in group 0 unless its type says otherwise: `declare const obj: group<1, uniform<Obj>>` puts it in group 1 (change 0190). The compiler keeps one slot counter for each group, and a binding takes the next free slot of its group. An imported file keeps its own places: when the module holds a binding of a group from that file, the file's other bindings of the group take their places in the count too (change 0210, §68). `group<G, T>` takes a whole-number literal `G` from 0 and a binding type `T`, and it has the type `T` in every other respect. A bad `G` is `TS8028`, `"group<G, T> takes a whole number from 0 and a binding type. Write \"declare const obj: group<1, uniform<Obj>>\"."`. Mixing `declare` and call form in one file shares the counter of each group; collisions still error.

Only the `const` half of the sketch form still compiles. Since a top-level `let` became a module
variable (§24), `let xs = storage<f32>()` is read as one as well and draws `TS8004 Unknown
function "storage<f32>()"`; write `declare const xs: storage<f32, "read_write">`.

`var` is not a resource declaration.

---

## 2. Value types — `type`, `interface` and `class`

Class values and their fields may be nullable in function scope: `C | null`, `T | null` and
`T | null | undefined` follow §76 (change 0098). Their logical types remain distinct even
when two-state optionals share a physical struct.


Plain data without field metadata uses a type alias:

```ts
type Camera = {
  view: mat4;
  pos: vec3;
};
```

`interface Camera { view: mat4; pos: vec3 }` is the same struct written a third way. A class,
a type alias over an object type, and an interface all produce one `StructDecl`; the compiler
accepts all three.

An object type literal stands wherever a type stands, with no alias (change 0165):

```ts
function area(s: { width: f32; height: f32 }): f32 { return s.width * s.height; }
function box(): { a: f32; b: f32 } { return { a: 1, b: 2 }; }
const local: { a: f32; b: f32 } = box();
declare const frame: uniform<{ size: vec2; time: f32 }>;
```

The compiler makes one struct for each set of field names and types. The order of the fields does
not matter, and a literal and a named struct of the same fields are one struct, so a write through
a parameter written as a literal reaches the caller's value. The emitted struct has a name that the
compiler chooses from the field set. A method signature and an index signature stay refused
(`TS8010`).

A type alias over anything else is another name for its target, which is what it means in
TypeScript (roadmap 0.3 item T2):

```ts
type Meters = f32;
type Color = vec3;
type Grid = array<f32, 16>;
type Point = Camera;
```

The alias resolves wherever a type may stand: a parameter, a return, a class field, a local
annotation, a module const, and the argument of `uniform<...>` or `storage<...>`. A chain
resolves through, and a cycle (`type A = B; type B = A`) is TS8002 naming the chain rather
than a recursion. A builtin name wins over an alias of the same name, so `type vec3 = f32`
does not make `vec3` a scalar. A generic alias has no one target type and keeps its refusal;
generics are roadmap 0.3 item T9.

A struct is the members written in it, whichever spelling declared it (an object type literal among them): a call
signature, an index signature and an optional (`a?: f32`) member are each rejected, since a
WGSL struct has no form for them and silently dropping one would change the buffer layout the
host fills. A spelling that declares a method is not a struct but a contract, which a class
may name in `implements`, a type parameter may take as its constraint, and a value may be typed by
as a value with a tag (§26, Rule 6.9). The
optional member is the one where the three spellings used to disagree: an interface refused it
and a class emitted it as required. They refuse it alike now. An `extends` clause is inheritance (roadmap 0.3 item T5, §26): the base's fields come
first and the derived ones after, so nothing is dropped.

An entry I/O field writes its attribute in its type (change 0111, change 0135, §3). A built-in
value is `builtin<"...">`, of the type WGSL gives it. Only
`builtin<"clip_distances", array<f32, N>>` writes its type. Every other field is a user-defined
input or output. `uv: vec2` leaves its location to the compiler, and `location<n, T>` states it,
to fix a number or to carry an option. The options are an object type (§53): `invariant` is the
second argument of `builtin<"...">`, and `interpolate` and `blend_src` are the third argument of
`location<n, T, O>`. Each type means its value type. A type carries in all three spellings, so
a struct used as entry I/O — where WGSL requires a built-in or a location on every member — may be a `class`, an
`interface` or a `type`. A `class` field needs no initializer and no `!` (`view: mat4`): the
stage that produces an entry I/O field fills it, and a struct field is zero until written. A
written `!` is accepted and changes nothing (change 0130, D3).

The decorated field (`@location(0) uv: vec2`, with `@interpolate`, `@invariant` or `@blend_src`
beside it) needs a **class field**, since interfaces and type-literal members cannot carry
TypeScript decorators. It stays accepted until the release after the migration release (change
0111, D5); `typeshade migrate` rewrites it to the type form. The other field decorators (`@align`,
`@size`, `@offset`, `@ignore`) are written on a class field and are refused, as below.

```ts
class Camera {
  @align(16)
  view: mat4;
  pos: vec3;
}

interface VsIn {
  position: location<0, vec3>;
  uv: location<1, vec2, { interpolate: "linear" }>; // not supported yet on the WebGL2 tier (Rule 10.3)
}
```

Of the attributes, the compiler applies `location`, `builtin`, `interpolate`, `invariant` and
`blend_src` today (§53). `location<n, T>`, with an `interpolate` option, and `builtin<"...">`
also apply to a bare entry PARAMETER, which is how a fragment entry that takes one varying
writes it. A bare parameter with no attribute is a user-defined input too (§3). The field
decorators are refused rather than silently dropped, under two codes: `@align` on a field is `TS8010` ("@align on a
field is not applied"), so the `@align(16)` above is *(target)*; `@size` is `TS8028`, named as
WGSL's attribute and not applied, since a field takes the size WGSL's layout gives its type
(§51); `@offset` and `@ignore` are `TS8028` ("Unknown attribute"), because neither WGSL nor the
compiler's attribute list has them. Measured, not assumed: each of the five was compiled to read
back its code.

`class` here is a struct with attributes, not an object.

Forbidden on these classes:

- `new Camera()` as a resource (a `new` on a class with a constructor builds a value, §26)
- `@compute` / `@vertex` / `@fragment` methods (an entry is a top-level function declaration, §3)
- no fields at all on an interface or object type alias; a fieldless class remains a value (§26)
- a field name that is not a plain identifier (`"my-field": f32`, `[key]: f32`)

Methods, a constructor and static functions are §26: each is a function of the module, and a
method reads `this` as its first parameter.

A struct is collected only when something **uses** it: a `declare` binding's `uniform<T>` /
`storage<T>` argument, a parameter, return or local annotation, or a field of another struct
that is itself used. Naming it in another TYPE declaration is not using it — `type Params =
Config`, `Config[]`, `Config | undefined` and `Readonly<Config>` all describe a type rather
than consume one, so none of them makes `Config` a shader struct. A `type` or `interface`
declaration nothing consumes is not a shader type at all — it may be a host-side shape
(`type Opts = { seed: number }`) — and is left alone, neither checked nor emitted, except
that its name counts toward the rule below. A `class` is always collected, as it always has
been.

One name, one declaration. A second class, interface or type alias of the same name is an
error, **including two interfaces**, which TypeScript itself would merge: the merged layout
would disagree with the one emitted here at every use site, so the ambiguity is refused
rather than silently resolved. It is refused whether or not anything uses the name (#172), so
the error sits on the second declaration and not on a use written later.

`declare` is the bind-group spelling; an `interface` is a value layout like any other.

---

## 3. Entries — stage attributes and explicit builtins

An entry is a function declaration at the top of the file or of a namespace, exported or not,
with exactly one **stage attribute** written before the declaration: `@vertex`, `@fragment` or
`@compute([x, y?, z?])` (Rule 8.1, change 0130). The stage marks the function, so it is the
language's attribute on the declaration (Rule 1.8). The order `export @vertex function` is
accepted and means the same. An entry takes its declaration's name.

Shader-stage inputs are **explicit function parameters**. TypeShade does not inject `gid`, `vid`, or `pid` as implicit globals.

```ts
@compute([64, 1, 1])
export function paint(
  gid: builtin<"global_invocation_id">
) {
  pixels[gid.x] += camera.pos.x;
}

@vertex
export function vs(
  vid: builtin<"vertex_index">,
  vin: VsIn
): vec4 {
  return camera.view * vec4(vin.position, 1);
}

@fragment
export function fs(
  pid: builtin<"position">
): vec4 {
  return vec4(pid.x, 0, 0, 1);
}
```

- No stage attribute → helper, not an entry.
- Two stage attributes on one function are refused (`TS8028`):
  `"@fragment" is a second stage attribute on "fs", after "@vertex": an entry has exactly one stage, "@vertex", "@fragment" or "@compute([…])" (Rule 8.1).`
- Builtins are ordinary entry parameters typed `builtin<"...">` (Rule 6.6). The type means the
  type WGSL gives the built-in value, so `gid` is a `vec3u` and `gid.x` a `u32` to the compiler
  and to the editor (Entry inputs and outputs, below).
- A builtin is not a hidden global; its dependency is visible in the function signature.
- The builtin name must match the target backend's supported builtin set.
- Workgroup size is the argument of `@compute`, an array of one to three whole-number
  literals, integer module constants or `u32` override names. A bare `@compute` and `@compute()`
  take the default of 64 (Rule 8.7).
- `y` and `z` default to 1, and WGSL spells only the extents it needs: `@compute([8, 8])` emits
  `@workgroup_size(8, 8)`, `@compute([4, 1, 2])` emits `@workgroup_size(4, 1, 2)`, and
  `@compute([64, 1, 1])` emits `@workgroup_size(64)` as it always did. `reflect()` reports the
  three default extents as `workgroupShape`, `[8, 8, 1]`, beside `workgroupSize`, which stays the `x`
  extent; it also reports override names by axis when present. A host sizes a dispatch as
  `ceil(n / extent)` workgroups per axis, using the selected pipeline's resolved `workgroupShape`.
  The CPU `dispatch`
  runs the same grid, with `global_invocation_id`, `local_invocation_id` and
  `local_invocation_index` filled in per axis (§25). `examples/gallery/workgroup-tile-2d/workgroup-tile-2d.shade.ts` is the
  gate's evidence.
- A shape over WebGPU's default compute limits (`x` and `y` 256, `z` 64, 256 invocations in all)
  compiles with a warning (`TS8026`) naming the limit, since only a device requested with that
  limit raised runs it. `createDevice({ programs })` requests that limit, where the adapter supports it (§69). The Device checks a selected shape against the active device's per-axis
  and total-invocation limits before creating the pipeline:
  `compute workgroup shape [16, 16, 2] has 512 invocations, over maxComputeInvocationsPerWorkgroup (256). WebGPU guarantees no more, so a device requested without raising that limit refuses the pipeline.`
- A `portable` kernel's workgroup stays one-dimensional (`SD0111`): the WebGL2 lowering draws one
  texel per invocation and has no workgroup to give `y` and `z` to.
- `@compute({ workgroup: [64, 1, 1] })` is refused (`TS8037`):
  `compute takes an array of one to three whole numbers, "@compute([64, 1, 1])"; "{ workgroup: [64, 1, 1] }" is not a workgroup shape.`
- A stage attribute takes no options: change 0131 removed `numerics` (§78), and change 0132
  removed `diagnostic`, whose work the compiler's rewrite does (Rule 8.5, §54). A written
  `@diagnostic(…)` is refused (`TS8028`), in the compiler and in the editor (§7).
- `@vertex` and `@fragment` take no argument list. An argument written on one is refused
  (`TS8028`), on the attribute, in the compiler and in the editor, and the function is still read
  as the entry (Rule 8.1):
  `"@fragment" takes no argument: write "@fragment" and delete "({ diagnostic: ["off", "derivative_uniformity"] })" (Rule 8.1).`
  The text quotes the argument as written. The empty list, `@vertex()` or `@fragment()`, is
  refused the same way, since a stage has one spelling (change 0130, amendment A1):
  `"@vertex" takes no argument: write "@vertex" and delete "()" (Rule 8.1).`
  `@compute()` stays accepted: its empty list means the default size (Rule 8.7). An argument
  that `@compute` or `@workgroup_size` cannot read is `TS8037`, as above and below.
- A type argument on a stage attribute or on `@workgroup_size` is refused (`TS8028`), as every
  decorator that is not a name is (Rule 6.7):
  `"@compute<f32>([8])" is not applied: an attribute is written "@name" or "@name(...)". Remove it.`
- A kernel function (§65) may state one extent with the optional attribute
  `@workgroup_size([128])`, in the same spelling as an entry's:
  `@workgroup_size([128]) export function scale(xs: array<f32>) { … }`. Its loops that do not
  reduce run at that size on WebGPU. Without the attribute the compiler chooses the size, 64 in
  this version (Rule 8.22). `@workgroup_size([8, 8])` is refused (`TS8037`), since a loop of a
  kernel function runs on the x index alone:
  `workgroup_size takes an array of one whole number, as "@workgroup_size([64])", or a module constant in it, as "@workgroup_size([TILE])"; "[8, 8]" is not one.`
  On a function that is neither a kernel function nor an entry it is refused (`TS8028`):
  `"workgroup_size" applies to a kernel function only: an exported function that takes an array with no size (Rule 8.22). Declare "f" without it.`
  On an entry it is refused (`TS8028`):
  `"@workgroup_size" is WGSL's attribute, written here as @compute's argument: @compute([64]) or @compute([8, 8]); on a kernel function, @workgroup_size([n]).`
  A function takes at most one `@workgroup_size([n])`. A second one is refused (`TS8028`), on
  the second attribute, in the compiler and in the editor, as a second stage attribute is, and
  the first one sets the size (Rule 8.22; change 0130, amendment A1):
  `"@workgroup_size([16])" is a second "@workgroup_size" on "scale", after "@workgroup_size([8])": a function takes at most one "@workgroup_size([n])"; delete "@workgroup_size([16])" (Rule 8.22).`

**The stage calls of change 0111 are refused.** Change 0111 wrote an entry as a `const` that a
stage call initializes: `vertex(f)`, `fragment(f)`, `compute([x, y?, z?], f)`, and
`workgroup_size([n], f)` for a kernel function. That form is not the language's form (Rule 1.8,
change 0130). The compiler and the editor refuse it with one `TS8028`, an error, on the name
called (Rule 6.7, change 0140):

```
a stage is an attribute on the function declaration: write "@vertex export function vs(…)", or run "typeshade migrate" (change 0130)
```

- The text names the attribute that replaces the call. For `compute([8, 8], f)` it names
  `@compute([8, 8])`. For `workgroup_size([128], f)` it names `@workgroup_size([128])` and
  begins `a kernel's size is an attribute`.
- An entry written as an arrow function or a function expression through a stage call is
  refused the same way (Rule 8.1).
- An option written after the function is named in the same diagnostic:
  `The attribute takes no options: delete "diagnostic: [...]"` (changes 0131 and 0132).
- A stage call that is no `const` at the top of the file or of a namespace gets the same code:
  a call in a function's body, in a `let`, in a list of constants, as a statement, or after
  `export default`. Its text names the place of the declaration in place of `typeshade migrate`.
- `export default` on an entry is `TS8028` on `default` (Rule 8.1):
  `an entry takes its declaration's name; write "export function k"`.
- Nothing else is said about a refused entry (Rule 12.4): the compiler still reads the call as
  the entry it stood for.
- A function, a constant or a parameter that the file declares under the name `vertex`,
  `fragment`, `compute` or `workgroup_size` is the file's (Rule 2.1). A call of it is not a
  stage call.

`typeshade migrate` rewrites each stage call to its attribute, and an `export default` entry to a
named one. A decorator on a parameter, `@builtin("vertex_index") i: u32`, is the decorated form
of change 0111: it warns once (`TS8028`, §7), and `typeshade migrate` rewrites it to the attribute
type.

### Entry inputs and outputs

An entry's input or output is a built-in value or a user-defined value (Rule 6.6, change 0135).

**A built-in value takes its type from WGSL.** `builtin<N>` is the value WGSL defines for `N`,
of the type WGSL gives it: `vi: builtin<"vertex_index">` is a `u32`, and
`pos: builtin<"position">` is a `vec4`, to the compiler and to the editor. A hover on `vi` reads
`vi: u32`. The compiler and the editor read the type from one table (`WGSL_BUILTIN_TYPES`).

- An option is the second argument: `builtin<"position", { invariant: true }>` (§53).
- `clip_distances` is the one name whose type the author chooses, `array<f32, N>` with N from 1
  to 8. It keeps its type argument: `builtin<"clip_distances", array<f32, 4>>`.
  `builtin<"clip_distances">` is refused (`TS8003`), and the editor shows that diagnostic alone:
  `Builtin "clip_distances" has no single type: write builtin<"clip_distances", array<f32, N>> with N from 1 to 8.`
- A written type that WGSL fixes, `builtin<"vertex_index", u32>`, is the migration form. In the
  release that ships change 0135 it compiles, with a `TS8028` warning on the written type, in
  the compiler and in the editor:
  `"vertex_index" has the type WGSL gives it, u32: write builtin<"vertex_index">, or run "typeshade migrate".`
  The release after it refuses the written type. `typeshade migrate` deletes it, and moves an option
  to the second argument.
- A written type that is not WGSL's stays `TS8003`:
  `Builtin "vertex_index" is "u32"; this declares it "f32".`

**A user-defined value takes its location from the compiler.** An input or an output that
carries no `builtin<…>` is user-defined: `uv: vec2`. The compiler gives it its location, unless
`location<n, T>` writes one. A written `n` is always the location. Where the value stands
decides what it is, as in WGSL, and how the compiler numbers it:

| Where the value stands | What it is | Its location when none is written |
| --- | --- | --- |
| A vertex entry's parameter, or a field of one | A vertex attribute | The lowest number no written location of that entry holds, in declaration order (the order the vertex buffer is packed in, Rule 6.8) |
| A field of a struct that a vertex entry returns | A value between stages | The lowest number no written location of that struct holds, in declaration order. The scope is the struct, so a struct has one set of locations wherever it is used |
| A fragment entry's input: a field of a struct no vertex entry returns, or a bare parameter | A value between stages | The location the field of the same name has in the vertex results of the program |
| A vertex entry's bare result | The position | Not a location: a bare vertex result is the position, and one written `location<n, …>` is refused (`TS8020`) |
| A fragment entry's result, or a field of it | A render target | The lowest number no written location of that entry holds, in declaration order. A bare result is location 0 |
| A compute entry's parameter, or a field of one | Refused | None: a compute entry has no user-defined input (`TS8029`, §7) |

```ts
"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  uv: vec2;   // @location(0)
  n: vec3;    // @location(1)
}

interface Color {
  color: vec4;   // @location(0), the first render target
}

@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i32(i) / 2) * 4. - 1.;
  const y = f32(i32(i) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y), n: vec3(0., 0., 1.) };
}

@fragment
export function fs(v: VsOut): Color {
  return { color: vec4(v.uv, v.n.z, 1.) };
}
```

- A fragment input that is a field of the struct the vertex entry returns has that struct's
  locations. This is the common case.
- A value between stages is linked by its name. GLSL ES 3.00 links a varying by name, and the
  compiler refuses two names at one location (§53).
- With several vertex or fragment entries, the compiler cannot read the pair that a host draws. The runtime
  reads it on the WebGPU and the WebGL2 tier. It throws a `TypeError` before any program is built. The cause
  is a slot with another name, or no vertex output at the slot:
  `@location(0) leaves "va" as "a" and enters "fb" as "b"; GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. Rename one of them, or draw another pair.`
- A fragment input that writes no location and whose name no vertex result has, or to which two
  vertex results give different locations, is refused (`TS8010`):
  `"FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.`
  `"FsIn.n" has no location and the vertex results give "n" 1 in "A" and 0 in "C": write location<n, T> on it.`
  A fragment entry in a file with no vertex entry therefore writes `location<n, T>` on each
  user-defined input.
- A fragment entry has one location input of a name. Two user-defined (location) inputs of one name
  at two locations are refused once for the name (`TS8010`), a parameter and a field, or the
  fields of two struct parameters, and the interstage sentences of that entry are not given as well:
  `"x" names inputs of "fs" at locations 1 and 0: a value between stages is linked by its name, so a fragment entry has one location input of a name. Rename all but one of them.`
  WGSL takes that program. GLSL ES 3.00 would declare the name twice, which it refuses, and a
  second spelling could not link by name, so the refusal keeps the two targets alike (Rule 6.6).
- A struct has one set of locations. A field that two places of its struct would give two
  numbers is refused (`TS8010`):
  `"S.a" has no location and its uses give it 1 as an input of "v1" and 0 as an input of "v2": write location<n, T> on it.`
- A user-defined value is a numeric scalar or a numeric vector. Another type is refused
  (`TS8003`), in the sentence `location<n, bool>` has (§53).
- An option is written on `location<n, T, O>`, with its number:
  `location<1, vec2, { interpolate: ["perspective", "centroid"] }>`.
- **The mixed case.** Each struct keeps its written numbers. With
  `interface A { pos: builtin<"position">; uv: location<0, vec2>; n: vec3 }`, `A.n` is 1: the
  lowest number no written field of `A` holds. With
  `interface B { pos: builtin<"position">; n: location<0, vec3> }`, `B.n` stays 0, as written.
- `reflect()` (`vertex.attributes[].location`, `entries[].io`) and the manifest report each
  location, written or given, in the same fields. A host that binds a vertex attribute or a
  render target by a number of its own writes `location<n, T>`, since reordering the fields
  renumbers the ones the compiler gives.
- The editor's hover shows the same number under the type, written or given:
  `value between stages at @location(0)` on `uv`, `vertex attribute at @location(1)`,
  `render target at @location(0)`, and `returns a render target at @location(0)` on a fragment
  entry with a bare result. A value with no location shows no such line: a built-in value, a
  field of a struct no entry uses, and a value refused with `TS8010`. A field of a struct that
  another file declares shows the number it has in the program that imports it (§68). In the
  declaring file, where the open programs that import it give the field different numbers,
  the hover shows one line for each program, with its file:
  `vertex attribute at @location(1) in a.shade.ts` and
  `vertex attribute at @location(2) in b.shade.ts`. A program that refused the field has its
  line too, with the code of its diagnostic: `no location in b.shade.ts (TS8010)`.

### What an entry may return

The shapes are the target's, not this compiler's, and there is one constraint per stage.

**The return type may be left off where the body says it** (Rule 8.19, change 0136). An entry
that writes no return type returns what its body does, as any function does: a bare `vec4`
vertex result is the position, a bare scalar or vector fragment result is `@location(0)`, and a
struct result carries its fields' attributes. An object literal it returns builds the one struct
whose fields are its names (§16). Both forms stay valid:

```ts
"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}

@vertex
export function vs(vi: builtin<"vertex_index">) {
  const x = f32(i32(vi) / 2) * 4. - 1.;
  const y = f32(i32(vi) % 2) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x, y) * 0.5 + vec2(0.5, 0.5) }; // VsOut
}

@fragment
export function fs(v: VsOut) {
  return vec4(v.uv, 0., 1.); // vec4, at @location(0)
}
```

The return type stays the author's to write where it says what the body cannot: a result that
is another built-in value (`builtin<"frag_depth">`, `builtin<"sample_mask">`), the
position with an option (`builtin<"position", { invariant: true }>`), or a location with a
fixed number (`location<2, vec4>`). `blend_src` is written on the two fields of a returned struct
(§53). A bare result that writes it is `TS8028`. A returned `f32` is a colour at location 0 unless
the signature says it is the depth. The editor shows the inferred result where the type would be
written: a hover on `vs` reads `vs(vi: builtin<"vertex_index">): VsOut` (Rule 12.7). A
compute entry returns nothing, and one that returns a value is refused (`TS8021`), with a written
return type (`: u32`) or with none. A written result that no entry may have (a struct with a
user-defined field, an `f64`, an optional) keeps its own sentence.

A vertex result is the position or a struct that carries it. A location on a bare vertex result
is refused: the value is the position or a location, never both (Rule 8.2, `TS8020`).

**A vertex entry returns the position.** A return typed `vec4` carries the position built-in on
its own, so the smallest vertex shader needs no struct and no parameters:

```ts
@vertex
export function vs(vi: builtin<"vertex_index">): vec4 {
  return vec4(xs[i32(vi)], ys[i32(vi)], 0., 1.);
}
```

That reaches both targets: `-> @builtin(position) vec4<f32>` on WGSL, and `gl_Position` on GLSL
ES 3.00, where it is not a varying and links nothing. A struct return carries the position in a
field, `pos: builtin<"position">`, and adds as many user-defined fields as the program wants,
each a value between stages (`uv: vec2`), which is the shape to reach for the moment anything
travels to the fragment stage.

The one constraint: a vertex entry has to produce a position, and nothing can invent one. A
struct return with no `builtin<"position">` field, a `void` return, and a bare type that is not
a `vec4` are each refused, naming the field or the type to write. WGSL says the same thing ("a
vertex shader must include the 'position' builtin in its return type"); saying it here means an
author reads it against the line they wrote instead of against generated text.

**A fragment entry returns one value, or a struct of render targets.** A bare return takes
location 0 at any width, so `f32`, `vec2`, `vec3` and `vec4` are all draw-buffer formats:

```ts
@fragment
export function fs(): f32 {
  return 0.5;
}
```

A struct return is the multiple-render-target form, one field per target, numbered in
declaration order where no `location<n, T>` states the number. A fragment
entry may also return nothing, which is what a program that only writes to storage does.

---

## 4. What we will not do

| Idea | Why not |
|------|--------|
| `@uniform const scale` | A resource is spelled by its type, `declare const scale: uniform<f32>` (§1). TypeScript parses a decorator on a `const` and refuses it itself (TS1206); the compiler refuses every decorator on a declaration as `TS8028` (§7) |
| `class Scene { @compute paint() {} }` | `this` is not a GPU instance; an entry is a top-level function declaration (§3) |
| Static class as bind group | Extra ban list; emit `.d.ts` instead |
| Per-decl binding numbers as the happy path | Host mismatch is silent on GPU |
| JS `Array` / `filter` length change | IR + WGSL constraints |
| A function held in a variable, returned, or chosen at run time | Accepted (Rules 8.17 and 8.18, change 0162). A function value is a tag, and a call of it is a switch on the tag; a function value in a binding, an entry's or kernel function's I/O, and `===` of two function values are `TS8002`, not supported yet |
| Implicit `gid` / `vid` / `pid` globals | Hidden stage inputs make dependencies less explicit |
| Recursion, direct or mutual | Accepted (Rule 8.4, change 0163). The compiler lowers each call cycle to a loop over an explicit stack that it owns, and a full stack rejects the call with `RangeError` (`Maximum call stack size exceeded`) |

---

## 5. Lowering

```
declare const camera: uniform<Camera>
        → BindingDecl { name, space: "uniform", binding: N, type: Camera }

declare const pixels: storage<f32, "read_write">
        → BindingDecl { space: "storage", access: "read_write", … }

camera / pixels in a function
        → varref (resource scope)

class Camera { view, pos }
        → StructDecl + field attrs

gid: builtin<"global_invocation_id">
        → entry parameter + builtin metadata

@compute([64]) export function paint(…)
        → FuncDecl + workgroup metadata
```

Same Expr / Stmt / FuncDecl / BindingDecl / StructDecl as the EDSL.

---

## 6. Implementation order

1. **Landed on main:** `declare` + `uniform<T>` / `storage<T>` → BindingDecl, varref, WGSL, duplicate-slot errors.
2. **`@compute([x,y,z])` + explicit builtin parameters** in that function only.
3. **`class` as StructDecl.** Fields without decorators first (`uniform<Camera>`).
4. **Field decorators** `@align` `@location` `@size` `@offset` `@ignore`.
5. **`@vertex` / `@fragment`** + explicit builtin and `VsIn` locations.
6. Reflect JSON + optional `.d.ts` for `declare` names.
7. **Attribute types** (change 0111): `builtin<N, T>` and `location<I, T>`. Change 0111 also
   wrote a stage as a call, `vertex(f)`, `fragment(f)`, `compute([…], f)` and
   `workgroup_size([…], f)`, which step 8 replaces. The decorators of steps 2 and 4 on a
   parameter or a field stay accepted until the release after the migration release.
   Change 0137 added a parameter qualifier, `@inout` or `@out`. Change 0142 removed it: an
   object parameter is the caller's object with no mark (§70).
8. **Stage attributes** (change 0130): `@vertex`, `@fragment`, `@compute([…])` and
   `@workgroup_size([n])` on the function declaration are the language's form, as in steps 2
   and 5. The stage calls of step 7 and `export default` on an entry are refused with `TS8028`
   (change 0140, §3).

Do not start Execution Graph or class methods before 2–4 are green. (Class methods landed as §26.)

---

## 7. Diagnostics (required)

| Situation | Error |
|-----------|-------|
| `declare const x: f32` | need `uniform<T>` or `storage<T>` |
| `declare let x: storage<T>` | `TS8099`. `"x" is a storage binding, and a binding is declared const: write "declare const x: storage<T, "read_write">". A storage binding's access mode is its second type argument, not the declaration keyword.` The binding is collected as `read_write` anyway, so the sentence is not buried (§1) |
| `declare let x: uniform<T>` | `TS8099`. `"x" is a uniform binding, and a binding is declared const: write "declare const x: uniform<T>". A uniform buffer is read-only, so there is no writable form of it to ask for.` |
| an access word outside `"read"` and `"read_write"` | `TS8002`. `storage<T, Access> Access is "read" or "read_write"; got "write". A storage BUFFER has no write-only mode; that is a storage texture's, texture_storage_2d<Format, "write">.` Collected as `read_write` (§1); TS2344 in the editor |
| a second type argument on a `uniform<T>` | `TS8002`. `uniform<T> takes one type argument. A uniform buffer is read-only, so it has no access mode to write.` TS2314 in the editor |
| the retired `{ access }` option on the call form | `TS8099`, naming the type-argument spelling to write (§1). Reported and ignored: the mode comes from the type argument |
| assign to a read resource: a `uniform<T>`, a `storage<T, "read">` or a `storage<readonly T[]>` (a `storage<T>` that no `"read"` or `readonly` promises is inferred `read_write` by a write that some entry reaches, and a write in a function that no entry reaches is accepted, Rule 6.2) | `TS8005`, whose sentence names the `storage<T, "read_write">` line to write when the target is a storage binding, the compiler READ its declared type (a recovered type names no line: the line would drop what it could not read) and the target is a place on some mode (`src.length` and a swizzle that repeats a component, `v.xx`, are each the same refusal on either mode, and name no line). TS2542 on an index and TS2540 on a field in the editor, before `compile()` is called (§1) |
| a storage binding the module writes that a vertex entry reads | `TS8099` at the vertex entry, one sentence: `WebGPU allows no writable storage buffer in the vertex stage, and the module writes "pos" that the vertex entry "vs" reads: give the vertex stage a separate binding, or declare "pos" readonly and write nothing to it.` (§1, Rule 6.2) |
| a storage binding declared `"read_write"` that a vertex entry reads, and that no other entry writes | `TS8099` at the vertex entry, one sentence: `WebGPU allows no writable storage buffer in the vertex stage, and "xs" is declared "read_write" while the vertex entry "vs" reads it: remove the "read_write" argument from "xs", or give the vertex stage a separate binding.` (§1, Rule 6.2) |
| a storage binding a vertex entry writes itself | `TS8099` at the vertex entry, one sentence: `WebGPU allows no writable storage buffer in the vertex stage, and the vertex entry "vs" writes "xs": write it from a compute or fragment entry, or give the vertex stage a separate binding.` (§1, Rule 6.2) |
| two resources share `@binding` | name both |
| a decorator on a declaration: a binding, an override, a `const` or `let` at any depth, an enum, an interface, a type alias, a namespace, a function declared in another function's body, or a `static` field | `TS8028`, one per decorator, saying what it is: `@group` and `@binding` are WGSL's and not applied, since `reflect()` reports the group and slot each binding gets (§1); `@id` is not applied, since the host sets an override by its name; `@size` and `@align` are named as a struct field's (§51); an attribute the compiler reads elsewhere by what it marks (`"@fragment" does not apply to a local function: it marks an entry function. Remove it.`); a name WGSL does not have either is `Unknown attribute`. The editor shows this sentence alone, without TypeScript's TS1206, or its TS2304 on a name the ambient library does not declare |
| `@size` on a function, a parameter or a class, `@align` on a function or a parameter | `TS8028`, `"@align" is WGSL's attribute for a struct field, not a function. Remove it.` On a field, and `@align` on a class, they keep their own sentences (§51) |
| `@std140` anywhere but on a class | `TS8028`, `"@std140" is not applied: WGSL lays out a struct by its own rules, which reflect() reports. Remove it.` On a class it keeps `TS8010`, `@std140 on a class is not applied.` |
| a decorator on a constructor, an overload signature, an abstract member, a mixin, a class expression, a class declared in a function's body, an index signature, or a parameter of one of those | `TS8028`, one per decorator, answered as on a declaration. On an overload signature an attribute its implementation reads is to be written there: `"@fragment" does not apply to an overload signature: it marks an entry function. Write it on the implementation.` The overload carrying `@fragment` used to leave the module with no entry |
| a decorator that is not a name, anywhere: `@N.k`, `@a.b(1)`, `@(fragment)` | `TS8028`, `"@N.k" is not applied: an attribute is written "@name" or "@name(...)". Remove it.` |
| an attribute where the place does not apply it: `@location`, `@builtin`, `@interpolate` or `@invariant` on a class, `@location` or `@builtin` on a function, a stage on a field or a parameter, `@blend_src` on a parameter | `TS8028`, naming what it marks: `"@location" does not apply to a class: it marks an entry's input or output. Remove it.` Each was dropped with no word |
| `@builtin`, `@location`, `@interpolate`, `@invariant` or `@blend_src` on a parameter of a function that is not an entry: a helper, a local function, a method, a constructor | `TS8028`, `"@location" does not apply to a parameter of a function that is not an entry: it marks an entry's input or output. Remove it.` Tint refuses the WGSL it was (`'@location' is not valid for non-entry point function parameters`) |
| builtin parameter on an incompatible stage | stage mismatch |
| a written type that WGSL fixes on a built-in value: `builtin<"vertex_index", u32>`, `builtin<"position", vec4, { invariant: true }>` | a `TS8028` warning, once, on the written type, in the compiler and in the editor (Rule 6.6, change 0135, the migration release): `"vertex_index" has the type WGSL gives it, u32: write builtin<"vertex_index">, or run "typeshade migrate".` The release after it refuses the written type. A written type that is not WGSL's keeps `TS8003` alone (§53) |
| `builtin<"clip_distances">`, with no type | `TS8003`, in the compiler and in the editor, which shows it alone: `Builtin "clip_distances" has no single type: write builtin<"clip_distances", array<f32, N>> with N from 1 to 8.` (§3) |
| a fragment input that writes no location, a field or a bare parameter, whose name no vertex result has, or to which two give different locations | `TS8010`: `"FsIn.n" has no location and the vertex results give "n" none: write location<n, T> on it.`; `… give "n" 1 in "A" and 0 in "C": …` (§3) |
| a fragment entry with two user-defined (location) inputs of one name at two locations | `TS8010`: `"x" names inputs of "fs" at locations 1 and 0: a value between stages is linked by its name, so a fragment entry has one location input of a name. Rename all but one of them.` (§3) |
| a field with no location that two places of its struct would give two numbers | `TS8010`: `"S.a" has no location and its uses give it 1 as an input of "v1" and 0 as an input of "v2": write location<n, T> on it.` (§3) |
| a user-defined input of a compute entry: a bare parameter, or a field of its struct, with a `location<…>` or with no attribute | `TS8029`: `"x" is a user-defined input of a compute entry, which has no user IO: a compute shader reads its work from resources and the builtin<…> invocation ids.`; with a location, `"x" is at a location<…> on a compute entry, …`. A bare parameter with no attribute compiled before, to WGSL that Tint refuses (§3) |
| `@compute` method on a class | an entry is declared at the top level, not on a class (Rule 8.1) |
| `@diagnostic(…)` anywhere: on a function, a field, a parameter or a declaration | `TS8028`, an error, in the compiler and in the editor: `"@diagnostic(…)" is not a decorator the compiler reads (Rule 6.7). Delete it: the compiler rewrites each implicit-LOD sample or derivative it can reach (Rule 8.5) and reports each other one with TS8052 and the reason. "typeshade migrate" deletes it.` Change 0132 removed the filter, with no warning release (§54) |
| a stage call of change 0111, `vertex(f)`, `fragment(f)`, `compute([…], f)` or `workgroup_size([…], f)`, and so an entry written as a `const`, an arrow function or a function expression through one, wherever it is written | `TS8028`, an error, once, on the name called, in the compiler and in the editor (Rule 6.7, changes 0130 and 0140): `a stage is an attribute on the function declaration: write "@vertex export function vs(…)", or run "typeshade migrate" (change 0130)`. The text names the attribute with its size, and an option written after the function to delete. Nothing else is said about the refused entry. A declaration of the file under one of the four names is the file's, and a call of it is not refused (§3) |
| `export default` on an entry | `TS8028`, an error, on `default`, in the compiler and in the editor (Rule 8.1, change 0140): `an entry takes its declaration's name; write "export function k"` (§3) |
| an argument or an empty argument list on `@vertex` or `@fragment`: `@vertex(1)`, `@fragment({ … })`, `@vertex()`, `@fragment()` | `TS8028`, an error, once, on the attribute, in the compiler and in the editor (Rule 8.1): `"@vertex" takes no argument: write "@vertex" and delete "(1)" (Rule 8.1).`, and for the empty list `… delete "()" (Rule 8.1).` (change 0130, amendment A1). The function is still read as the entry (§3). `@compute()` is accepted (Rule 8.7). A type argument, `@compute<f32>([8])`, is the row "a decorator that is not a name" above |
| a second `@workgroup_size([n])` on one function | `TS8028`, an error, on the second attribute, and on each further one, in the compiler and in the editor (Rule 8.22; change 0130, amendment A1): `"@workgroup_size([16])" is a second "@workgroup_size" on "scale", after "@workgroup_size([8])": a function takes at most one "@workgroup_size([n])"; delete "@workgroup_size([16])" (Rule 8.22).` The first one sets the size (§3, §65) |
| a decorator of the decorated form where it is read: `@builtin`, `@location`, `@interpolate`, `@invariant` or `@blend_src` on a parameter or a field | a `TS8028` warning, one per decorator, in the compiler and in the editor, naming the new spelling (change 0111, the migration release): for an attribute the member's type, `write "pos: builtin<"position", { invariant: true }>"`. A decorator refused where it is written keeps that refusal alone. The release after it refuses each one. The editor drops TypeScript's TS1206 on a parameter's decorator only while `compile()` warns on it. A stage attribute on a function, `@vertex`, `@fragment`, `@compute(…)` or `@workgroup_size(…)`, is the entry's form (change 0130): no warning, and the editor drops its TS1206 in every file. A parameter qualifier, `@inout` or `@out`, is no decorated form. Change 0142 removed it, and `TS8073` refuses it (§70). The editor reports no TS2564 (`strictPropertyInitialization: false`) |
| the type form of a parameter qualifier, `inout<T>` or `out<T>`, in any type position: a parameter, a local, a result, a type alias, a generic argument or a field | a `TS8028` error, once, at the written `inout<…>`, in the compiler and in the editor (change 0142). On an object parameter: `"inout<array<f32, 2>>" was removed (change 0142): an object parameter is the caller's object with no mark. Delete "inout<>" and write the type: "a: array<f32, 2>".` Elsewhere: `"inout<f32>" was removed (change 0142): it was the type form of a parameter qualifier, and here the type is "f32". Write that type.` The ambient library no longer declares `inout<T>` and `out<T>` |
| a function that reaches itself, directly or through other functions | `TS8031` on the call that closes the cycle, naming the whole cycle |
| `.length` on an `array<T>` with no `N` that is not in storage | `TS8032`. A `storage` array reads the bound buffer's length as `arrayLength(&x)` (§20); for a local, a parameter or a `uniform<array<T>>` the fix is an explicit size, `array<f32, 3>` |
| a call of a name that change 0112 removed: `arrayLength`, `log10`, `log1p`, `expm1`, `cbrt`, `hypot`, `sum`, `none`, `pow`; a read of `PI`, `E`, `LN2`, `LN10`, `LOG2E` or `LOG10E`; `any(xs, p)` or `all(xs, p)` | `TS8004` for a call, `TS8022` for a read, `TS8019` for the two folds, each in one sentence that names the spelling to write: `arrayLength was removed: write xs.length.`, `PI was removed: write Math.PI.`, `any expects 1 argument, got 2; the array fold was removed: write xs.some(p).` (§10) |
| a vector or matrix argument to a `Math` member: `Math.sqrt(v)`, `Math.max(v, 0.)`, `Math.pow(v, w)` | `TS8003`, in one sentence that names the WGSL name or operator that takes the vector: `Math.sqrt takes a number; for a vec3 write sqrt(v).`, `Math.pow takes a number; for a vec3 write v ** w.` The editor reports the same sentence (§10) |
| A module variable declared or used where its address space forbids | `TS8033`. A `let` with neither type nor initializer, a resource type without `declare` (`"dst" is a storage binding the host provides, and needs declare: write "declare const dst: storage<array<f32>, "read_write">".` — the mode is the one the `let` asked for, and a resource with no type argument names the shape `storage<...>`), a `const` with a wrapper, a `workgroup` initializer, a type the space cannot hold, an initializer that is not a constant, or workgroup memory read from a vertex or fragment entry (§24) |
| A barrier where one cannot stand | `TS8034`. `workgroupBarrier()` or `storageBarrier()` in a vertex or fragment entry, or used as a value (§25). One under a branch the invocations may not share is `TS8052` (§54) |
| A class member the surface does not take, or a method call the class rules refuse | `TS8035`. A static field that holds a function, a decorator on a method, `this` outside a method, a method called on the class or a static function on a value, a member the class does not have, a member a class that extends declares as another kind than its base, `super.f` on a field that holds a function, a method that changes its object called on a `const` whose value something else may hold, a parameter or a dropped value, one that returns nothing used as a value, a `private`, `protected` or `#x` member named where TypeScript does not allow it, or a changing call on the copy a `return this` method hands back inside an expression (§26) |
| A call that passes an object, with a later argument that may write into that object and also put another one in its place | `TS8099`: the function would read the object from before, which no target keeps. To read the new object, take the later argument in a `const` on a line of its own first; to read the object as it was, pass a copy (§26, Rule 7.9) |
| An object literal that calls a function in a field and writes its fields in another order than the type declares, where no statement can hold the call: the body of `(): R => ({ b: g(), a: n })`, a class field's initializer, a loop's condition | `TS8099`: the call would run in the declared order, and TypeScript runs it in the written one. Write the fields in the declared order, or put the object in a `const` first. In a statement the literal runs in the written order (Rule 7.9) |
| A list assignment that may change its own list: `[gz[f()], n] = ga` where `f` writes an element of `ga`, `[ga[1], ga[0]] = f()` where `f` may give back an array that has a name, and a choice of lists with a `??` in one arm | `TS8099`: TypeScript reads each element just before it stores it, which is not supported yet for these. Write one assignment for each place, copy the list with `.slice()`, or write the choice as an `if` (Rule 7.9) |
| A call that writes in a `while` condition, anywhere but as one side of its comparison | `TS8006`. The condition runs on every iteration, so the call cannot move ahead of the loop to run in source order; compare the call alone, or call it into a `let` at the end of the body (§26, Rule 7.9) |
| A write to an element, a field or a component whose own statement calls a function that replaces the object that holds it (`ga[1] = f()` where `f` does `ga = […]`, `s.a[1] = s.renew()`, `v.y += f()`) | `TS8099`, one sentence that names the place (`A place` where a loop header writes two such places and both writes may run code): `"ga[1]" is written here, and a call in this statement may replace the object that holds it. TypeScript writes into the object from before the call, which is not supported yet.` For a vector or a matrix the sentence ends `… TypeScript writes into the vector from before the call, and WGSL into the new one.` "May" stands for an index that the compiler does not know: `ls[i].a[1] = f()` where `f` replaces `ls[j]`. A call that writes elements or fields in place is taken (Rule 7.9, #2693) |
| A name the file does not declare: a value, a callee, a type, a field, a member, an assignment target, an attribute, a `@builtin` id, an `enable` extension, an import | `TS8022`, `TS8004`, `TS8002` and the rest, on the name, with the remedy in one order (Rule 12.1): TypeShade's spelling of a GLSL or HLSL name (`lerp` is `mix`), else the name of the same kind it is spelled like (`Did you mean "clamp"?`), else the declaration it needs. `window`, `Date` and `fetch` are such names, once, where they are used, in a body a call lowers or not; a type nothing declares is `TS8002` wherever it is written, a claim, a type argument (`B<vec3<Foo>>` included), an alias, an `implements` clause and the base a class or an interface extends included. A type the library declares for TypeScript's own use (`Number`, `Object`) read or called is said to be one, and `Math`, `console` and `Symbol` to be what they are. A name the file declares is the file's, whatever it spells, `class Mat` and `interface Pick` included (§28), except `eval` and `arguments`, which strict mode lets no variable, parameter or function bind (`TS8068`) |
| A math builtin called with arguments its signature does not take | `TS8036`. Two shapes that had to agree (`dot(vec3, vec2)`, `clamp(v, 0., 1.)` on a vector), an element kind the builtin has no form for (`sin` on an integer vector), a scalar where a vector is due (`normalize(s)`, `cross` on a `vec2`), `mix`'s factor, `refract`'s eta, `ldexp`'s exponent or a bit offset of the wrong shape, or `transpose` on a non-matrix; the fix is named (§10) |
| `new` on anything but a class the file declares | `TS8035`, once for the file, naming what the target is and what to write: a WGSL constructor or a function is called without `new`, a WGSL type with no constructor (`sampler`, a texture) and a type the library declares for TypeScript (`Array`) are types, `Symbol` is the library's own, an enum's values are its members, a mixin applied to a class is built through a class that extends it, and an interface, a type alias, a namespace, a type parameter, a value and an `abstract` class are no class to build. A target nothing declares, and a member the object before it does not have, is `TS8022` (§26) |
| A local read before it is assigned on every path | `TS8075`, by TypeScript's TS2454 rule, which the editor shows in TypeScript's place: `"s" is read here before it is assigned on every path. Assign it before this read, or declare it with a value (Rule 7.6).` No parameter qualifier assigns a variable now (change 0142, §70) |
| A statement that puts an object that has a name into another holder (`q = a`, `xs[0] = a`, `[a, a]`, `new B(a)`, `xs.push(a)`) where `a` is no local of the function, or is used after the statement; a `const` that names the result of a call that may give an object that has a name, where the function writes an object after it; a statement that puts another object where a second name still names | `TS8099`, one sentence for each of rules 2, 4 and 5 of §70. Rule 2: `"a" is stored in a second place here, and it is used after that. One object under two names is not supported yet (change 0142, stage 3). Store it where it is last used, or build a new object for the second place.` Where the value is no local, `"xs[1]" already has a name, and this statement gives it a second place.`. Rule 4: `"c" would name an object that "pick(a, b)" gives back, which may already have a name, and the function writes an object after that. One object under two names is not supported yet (change 0142, stage 2).` Rule 5: `"q" names "ps[0]", and this statement puts another object there while "q" is still used. That is not supported yet (change 0142, stage 2).` Rule 6 of §70 lifts the first two where the program never writes an object of that type |
| A parameter qualifier, `@inout` or `@out`, on any parameter | `TS8073`, naming the edit (§70): `"@inout" was removed (change 0142): an object parameter is the caller's object with no mark. Delete "@inout".` On a number, a `bool`, a vector or a matrix: `"@inout" was removed (change 0142): a number, a bool, a vector and a matrix are values. Return the value, and write [a, b] = f(a, b) for more than one.` The editor shows it alone, with no TS1206 beside it. `TS8073` also refuses an argument that may be a second name of an object, handed on from an expression to a written parameter (stage 2) |
| A module const, a module `let`, a static field or an enum member whose initializer calls a function or builds a class of the module | The declaration's own sentence, once, naming it as written (`S.K`): `TS8003` for a constant, which is folded before any function exists, so the value is built inside the function that reads it; `TS8033` for a module variable. A read or a write of it, and a module `let` built from it, add nothing (§12, §24, §26) |
| An optional value (`T \| undefined`, §76) read where a `T` is needed and nothing narrowed it: an operand, an argument, a `return` of a non-optional function, an index, a member read | `TS8003`, in TypeScript's TS18048, TS2532 and TS2538 place, which the editor shows alone: `"v" is "f32 \| undefined" here, and "*" takes an f32. Test it first, "if (v !== undefined)", or give the absent case a value, "v ?? 0.".` An optional as a condition, `v!`, `undefined` where nothing expects an optional, and `x === undefined` on a value that is always there are `TS8003` too, each naming the edit; `o?.m()`, `typeof v` and a call read twice in a loop condition are `TS8099` (Rule 7.10) |
| `T \| null`, `T \| undefined` or `T \| null \| undefined` where no optional may stand: an enum member, a `Map` or `Record` value, or a struct or an array that holds one in a binding, a module variable or constant, an override, an entry point's parameter or result, or a kernel function's parameter or result | `TS8002`. `"f32 \| undefined" holds a value and a flag saying whether it is there, which a local, a parameter, a function's result, a struct field or an array element may hold; a binding may not. Carry a u32 flag beside the value, "f32".`, and through a struct or an array `"U" holds "w: f32 \| undefined", a value and a flag saying whether it is there, which a local, a parameter, a function's result, a struct field or an array element may hold; a binding may not. Carry a u32 flag beside the value, "f32".` A kernel function's result names its own two forms: `…; a kernel function's result may not. Carry a u32 flag beside the value, "f32", in an array the function writes, or return a struct with a "found: u32" field beside it.` (#792) (change 0093; §28, §76) |
| A loop that pushes onto the array a kernel function grows, whose start or bound reads a value the call does not know before it runs (the counter of a loop around it, an element of an array parameter, the length of the array itself), in a function that no count pass serves, where the proof accepts every loop and the function could otherwise run on a device (§65, change 0114, Amendment A17, R3-Q2) | `TS8070`, a warning, on the first such loop, in the compiler and in the editor: `"for (let j: u32 = 0; j < counts[at[i]]; j++)" pushes onto "out", and its start or bound reads a value the call does not know before it runs, so this function runs on the CPU, where the array grows as it is pushed to.` The function runs on the CPU tier, where the array grows as it is pushed to. |
| An optional parameter `x?: T` on an entry point or on a kernel function, `x?: T = d`, or a required parameter after an optional one | `TS8020`, on the parameter (change 0093; §14, §76): `An entry's parameters come from the pipeline, not from a call, so "w" cannot be optional. Write "w: T".`; `A kernel function's parameters come from the host, not from a call, so "k" cannot be optional. Write "k: T".`; `"k?: T = d" gives "k" two fillers: a parameter is optional, or has a default, not both (TypeScript's TS1015). Write "k?: T" or "k: T = d".`; `"x" is required and follows the optional parameter "k": a required parameter cannot follow an optional one (TypeScript's TS1016). Write "x?: T", or move it before "k".` The editor shows each in TypeScript's TS1015 or TS1016 place |

---

## 8. Example

Compiles today. `@align(16)` on `view` is part of the frozen grammar (§2) but the compiler
rejects it (`TS8010`, "`@align` on a field is not applied"), so it is left out here.

```ts
"use typeshade";

class Camera {
  view: mat4;
  pos: vec3;
}

declare const camera: uniform<Camera>;
declare const pixels: storage<array<f32>, "read_write">;

@compute([64, 1, 1])
export function paint(
  gid: builtin<"global_invocation_id">
) {
  const i = gid.x;
  pixels[i] = pixels[i] + camera.pos.x;
}
```

**Rule:** a target example — grammar this document freezes but the compiler does not accept
yet — stays in this document, is labelled *(target)*, and is never copied into `README.md`,
the org profile, or any other front-facing page. Those pages carry only examples that
compile, which `src/compiler/ts/doc-snippets.test.ts` enforces.

**Numbering:** §§9 to 18 below are issue #8's A2, A6, A8, A9, A3, A10, A7, A11, A15 and A16,
which reserved those numbers while they were in flight and appended here in issue order. The
sections took the next free numbers so the A-item branches did not all claim §9 and collide on
merge. §19 is issue #47, §20 is issue #46, §21 is issue #38, §22 is issues #71, #68 and #20, §23 is roadmap 0.2 item 4, §24 and §25 are item 5 (design #82), §26 is design #86, and §27 is item 7.

---

## 9. Assignment targets

A write lands on a name, or on a field, component or element of one. The chain may be as
deep as the types allow; what decides whether it is legal is the **root** of the chain.

```ts
v = vec3(0., 1., 0.);      // a name
v.x = 0.;                  // a component
v.x += 1.;                 // and the compound and ++ / -- forms
o.pos = vec4(p, 0., 1.);   // a field
o.pos.x = 2.;              // a component of a field
ps[i].a = 1.;              // a field of an element
pixels[i] = 1.;            // an element
```

| Root | Writable? |
|------|-----------|
| `let` local | yes |
| `declare const x: storage<T, "read_write">` | yes |
| `const` local | no: `TS8005` |
| `declare const x: uniform<T>` / `storage<T, "read">` / `storage<readonly T[]>` | no: `TS8005` |
| `declare const x: storage<T>` | yes: an entry that writes it makes it `read_write` (Rule 6.2, change 0114, Amendment A17) |
| a function parameter | no: `TS8018` |
| an object parameter that the function writes | yes: the caller's object (§70) |
| anything that is not a name (`vec3(0.).x`) | no: `TS8018` |

The parameter row covers writing **through** a parameter (`p.x = 1.`, `p.xs[i] = 1.`) and
writing it **whole** (`p = 1.`, `p += 1.`, `p++`) alike. The whole write used to be accepted and
emitted as `p = 1.0;`, which Tint refuses; it is `TS8018` now, naming the local to copy it into
(§52). An object parameter (a struct, a class instance or an array) is the exception: it is the
caller's object, so `p.x = 1.` and `p[i] = 1.` write the object the caller passed. A whole write
`p = new P()` makes `p` a local. After a write to the caller's object through `p`, it is `TS8099`,
not supported yet (§70, change 0142).

A swizzle target of `=` and of every compound `op=` may name **two to four distinct**
components (change 0106): `v.xy = r`, `p.zx += r`, `c.rgb *= s`. The right-hand side has the
swizzle's type, or is a scalar where the operator has a vector-scalar overload. Every old
component the operation reads is read before any is written, so `d.xy *= d.yx` with
`d = vec2(2., 3.)` gives `vec2(6., 6.)`, and `e.yx *= vec2(0.5, 2.)` with `e = vec2(2., 3.)`
gives `vec2(4., 1.5)`. A non-constant index of the target (`ps[next()].xy += r`) is read once,
before the right-hand side. The emitted code is a `let` of the result and one write per
component, on WGSL and on GLSL ES 3.00 alike, so no `swizzle_assignment` extension is needed.
A swizzle that names a component twice (`v.xx = …`) is rejected with `TS8018`, which names the
repeated component. `++` and `--` still take one
component. A lane and a swizzle of an emulated-double vector are places in the same way (§39).
`v.r` `v.g` `v.b` `v.a` are components like `v.x` … `v.w`.

`++` and `--` step a **numeric scalar**: `f32`, `i32`, `u32` and `f64`. On a member or element
target they lower to the compound form (`ps[i].a += 1.`), so the target is written once instead
of read and written back; a bare name keeps `i = (i + 1)`.

Everything else is rejected with `TS8018`. A bool, a struct, an array and a matrix have nothing
to add `1` to. A **vector** is rejected too, native and emulated-double alike: the step is one
literal of the target's type, and no vector literal has a spelling, so `v++` never emitted
shader text on any target. Write the addition out instead:

```ts
v = v + vec3(1., 1., 1.);   // instead of v++ on a vec3
```

An `i32` or `u32` vector takes the same addition with bare literals, `v = v + vec2i(1, 1)`,
because a literal inside a vector constructor takes the constructor's element type (§13), and so
does a `vec3f64`, `v = v + vec3f64(1., 1., 1.)`. The refusal names the example in the vector's own
type.

Lowering is the same `assign` / `assignOp` the EDSL's `v.x.assign(a)` and `o.pos.assign(v)`
produce, so the two surfaces stay IR-equal here.

Binding a value to another name **copies** it, as it does on both GPU targets: after
`let w = v; w.x = 100.`, `v` is unchanged, on the GPU and in the CPU oracle alike.

## 10. Builtins, casts and `discard`

The scalar casts are `f32(x)`, `i32(x)`, `u32(x)`, `bool(x)` and `f64(x)`. `bool(x)` is
"x is not zero", WGSL's own conversion, and is spelled with the compare it means. `f64(x)`
converts an `f32`, an `i32`, a `u32` or a `bool` to the emulated double, each exactly (§39);
casting a value to the type it already has is that value.

Free builtin functions, callable without a `Math.` prefix, are the GLSL / WGSL names the IR
carries. Beyond the set that was already there (`sin` … `clamp`, `mix`, `smoothstep`, `step`,
`length`, `dot`, `cross`, `distance`, `normalize`, `mod`, `fract`, `degrees`, `radians`,
`inverseSqrt`):

| Spelling | Meaning |
|----------|---------|
| `exp2(x)` | 2ˣ |
| `saturate(x)` | `clamp(x, 0., 1.)`; GLSL ES 3.00 has no `saturate`, so it is inlined there |
| `fwidth(x)`, `dpdx(x)`, `dpdy(x)` | screen-space derivatives (`dFdx` / `dFdy` in GLSL) |
| `fma(a, b, c)` | `a·b + c`; GLSL ES 3.00 has no `fma`, so it is inlined there |
| `atan(y, x)` | the two-argument arctangent (`atan2` in WGSL); `atan(x)` is still one argument |
| `select(f, t, c)` | the value of `t` where `c` is true and of `f` elsewhere. **WGSL's order: the condition is last.** A call: `f`, `t` and `c` are all evaluated, in that order (Rule 7.9). Write `c ? t : f` to run one arm. A vector-of-bools `c` picks per component (§27). A matrix, a struct or a fixed-size array takes a `bool` `c` only (a texture, a sampler, a function and a runtime-sized array are not values it can hold: `compile()` and the editor refuse the first, the second and the last with `TS8003`, `select cannot take texture_2d<f32> arms: a resource handle is not a value, and no variable can hold one. Read each resource where it is used, and select between the results.`, and Tint refuses the `var` that would hold each), and lowers to an `if` on each target as `c ? t : f` does (§31), with `f`, `t` and `c` still evaluated in that order (Rule 7.9); the editor takes the same forms |
| `a ** b` | WGSL's `pow(a, b)`, the one spelling of it (change 0112). Both operands must have one type; splat a scalar exponent |
| `reflect(i, n)`, `refract(i, n, eta)`, `faceForward(n, i, nref)` | the geometry three; `faceforward` in GLSL. `eta` is a scalar |
| `transpose(m)`, `determinant(m)` | on a `mat4`; `determinant` is an `f32` |
| `ldexp(x, e)` | `x · 2ᵉ`; `e` is an `i32`, or an integer vector of `x`'s shape. A bare literal `e` is an `i32`. GLSL ES 3.00 has no `ldexp`, so it is `x * intBitsToFloat(((e >> 1) + 127) << 23) * intBitsToFloat(((e - (e >> 1)) + 127) << 23)` there, the scale built in two halves so that every legal exponent, -149 to 128, agrees with WGSL (§38) |
| `countOneBits(x)`, `reverseBits(x)` | on a `u32` or `i32` or a vector of them; the `_popcnt` / `_brev` helpers in GLSL (see below) |
| `countLeadingZeros(x)`, `countTrailingZeros(x)` | 32 for zero; the `_clz` / `_ctz` helpers in GLSL |
| `firstLeadingBit(x)`, `firstTrailingBit(x)` | the result keeps `x`'s type (all ones for "none": `0xffffffff` on a `u32`, `-1` on an `i32`); the `_msb` / `_lsb` helpers in GLSL |
| `extractBits(e, offset, count)`, `insertBits(e, newbits, offset, count)` | WGSL's clamping of `offset` and `count` to the 32 bits, on the CPU too; the `_xbits` / `_ibits` helpers in GLSL. An `extractBits` whose `offset` and `count` are constants needs no helper there: `extractBits(w, 13, 11)` is `((w >> 13u) & 2047u)`. An empty field and the output of `emitGlslFragment` keep it. Bare literals there are `u32` |
| `dpdxCoarse(x)`, `dpdxFine(x)`, `dpdyCoarse(x)`, `dpdyFine(x)`, `fwidthCoarse(x)`, `fwidthFine(x)` | the derivatives at a stated granularity; GLSL ES 3.00 has one of each kind and picks its own, so they spell `dFdx` / `dFdy` / `fwidth` there. Fragment-only, like the plain three |

Roadmap 0.2 item 8 added the rows from `reflect` down. Each is evaluated by the CPU oracle
(the derivatives as the zero placeholder the plain ones are, under `gpuStubs`), the bit
builtins by the argument's static kind where a `u32` and an `i32` differ (a reversed top bit
reads negative, a "none" is `0xffffffff` or `-1`, an extracted field is sign-extended). `frexp`
and `modf` return a struct on WGSL and are not here yet; they come with the implicit result
struct they need on GLSL.

**`structuredClone(v)`** (change 0142) gives a deep copy, as ECMAScript's function of that name
does. It takes a struct that is no class, or an array with a size, and the result is a new
object that no other name holds. A struct and an array are objects here (§70), so a copy is the
one way to get a second object from a first. `structuredClone` of an instance of a class is
`TS8099`, not supported yet (change 0142, stage 3): to copy an instance, build one with `new`,
or call a method of the class that returns a new one.

GLSL ES 3.00, which is what WebGL2 compiles, has none of the eight bit builtins (GLSL ES 3.10
added `bitCount`, `findMSB` and the rest, and ANGLE refuses each with "no matching overloaded
function found"). The GLSL emitter writes each as a small function over the shifts, masks and
comparisons ES 3.00 has, one overload per argument type the module calls it with, and defines
them ahead of the module's own functions: `_popcnt`, `_brev`, `_msb`, `_lsb`, `_clz`, `_ctz`,
`_xbits` and `_ibits`. A signed overload casts to the unsigned one and back, `_msb` on a
signed value first flips a negative one so the search finds the highest bit that differs from
the sign bit, and the results are WGSL's in every pinned case (32 for the zero counts, all
ones for the first bit of a zero, the clamped offset and count). The helpers were run on
ANGLE against the CPU functions over 1632 values, and the `bit-bump` example carries them
through the compile gate. Its two
`extractBits` calls have constant fields, so no example calls `_xbits`. A module that calls none of the eight carries none of the helpers.

**The arguments are checked (roadmap 0.2 item 9, #57, TS8036).** Until then the builtins were
lowered by arity alone: `dot(a, b)` with a `vec3` and a `vec2`, or `clamp(v, 0., 1.)` with a
vector `v`, drew no diagnostic and emitted a call Tint refuses with "no matching call". The
rules are WGSL's, one per signature shape. The componentwise builtins (`min`, `max`, `clamp`,
`step`, `smoothstep`, `atan(y, x)`, `fma`, `distance`, `dot`, `reflect`, `faceForward`
and the rest) take arguments of one type. `min` and `max` also accept a scalar beside a vector
and lower it to a vector splat (`vec3(x)`); the other builtins refuse that shape with the same
fix, `mix(a, b, t)` on a vector of `f64` among them (`mix(d, x, t)` with a scalar `x` names `vec2f64(f64(x))`). Two kinds of one shape still need the cast: `f32(x)` or `i32(x)` for a builtin that takes
both, and the float cast alone for one with no integer form, so `x ** n` with an `i32` `n`
names `f32(n)` (#616). Two vector sizes are refused as such. `mix(a, b, t)` alone takes `t` as the vectors' type or a scalar of their element kind,
and `mod(x, y)` a scalar `y` against a vector `x`. `refract` takes a scalar eta, `ldexp` an `i32`
exponent (a `vec3i` for a `vec3` `x`), `extractBits` and `insertBits` a `u32` offset and count,
`cross` two `vec3`; `normalize`, `dot` and the geometry four take vectors only, `transpose` and
`determinant` a matrix. Each builtin has its element kinds: the float ones refuse an integer
(`sin(vec3i)`, `mix` on integer vectors), `abs`, `min`, `max` and `clamp` take any number, `sign`
an `f32` or `i32`, the bit builtins an `i32` or `u32`. The diagnostic sits on the offending
argument. An emulated double follows the same rows: a math builtin that takes an `f32` takes an `f64`,
one that takes a `vec3` takes a `vec3f64`, and an `f32` beside an `f64` widens. §39 names the
builtins that refuse a double. The result
type follows the operand deciding the shape: `dot` of integer vectors is that
integer, and a written number in the first position takes an integer peer's kind (§13).

A function the file declares or imports (§68) wins over every builtin function of its name: a name
in the table above, a WGSL built-in function, the free spelling of a `Math` member, and a
TypeShade extension that is a function (`random`, `zip`, `fill` …). A call of the name reaches the
declaration in the constant folder, on the CPU, on WebGPU and on WebGL2, as TypeScript's lookup
finds the file's own name before a global and as WGSL's own scoping has it, where a module-scope
declaration hides a predeclared function. `fract(x)` and `fract(1.25)` beside a declared
`fract` both call it, and the editor's hover shows it. A call of a builtin the file never wrote
keeps meaning the builtin: the `fract` that `random(p)` expands to, and a `Math.pow(a, b)` beside
a declared `pow`.

A `Math` member takes and returns scalars, as ECMAScript's does (Rule 9.4, change 0112): the
ambient `MathObject` declares no vector overload, and `Math.sqrt(v)` or `Math.max(v, 0.)` on a
`vec3` is refused in the compiler and in the editor with the same `TS8003` sentence, which names
the builtin that takes the vector (`sqrt(v)`, `max(v, 0.)`; `v ** w` for `pow`). The vector math
stays on the free WGSL names above. A name bound to a member (§12) takes the member's scalar
signature the same way, `min` and `max` included.

A value constructor is the one thing that does not give way. A declaration named like a scalar
cast, a vector, a matrix or `array` (`f32`, `vec3`, `mat2x2f` …) does not take a call of that
name, as a type name wins over an alias of the same name (§2): `f32(x)` beside a declared `f32`
is the cast, and the declaration is a function nothing calls by that name. `bool` and `f64` stay
the declaration's: files declared functions of those names before they were builtins, and an
addition does not change what a program means.

A name a body declares, a local function (§14) or a parameter that takes a function, wins over
every builtin in the same way, as TypeScript's lookup finds it first. `step(i)` on a parameter
`step` calls the function the call handed over, and a local `const mix = …` is the one `mix(…)`
calls, where both reached WGSL's builtin before.

`discard` kills the fragment:

```ts
"use typeshade";

interface Color {
  color: vec4;
}

@fragment
export function fs(p: builtin<"position">): Color {
  if (p.x > 0.5) {
    discard;
  }
  return { color: vec4(1., 0., 0., 1.) };
}
```

It is allowed in a fragment entry, and in a helper as long as no vertex or compute
entry can reach it: the check closes over the call graph, so `discard` inside a helper a
vertex entry calls is rejected too, naming the helper and the entry. The three screen-space
derivatives (`fwidth`, `dpdx`, `dpdy`) are fragment-only by the same rule. `discard()` is refused
with the remedy: `discard` is a statement, written without the parentheses.

A function whose result is not `void` may end in `discard` on a path where another path returns: both
halves read `if (p.x > 1.) { discard; } else { return vec4(1.); }` as returning on every path. The emit
adds a `return` of the zero value of the result after it, because WGSL reads `discard` as a statement
that falls through. A path that reaches the end with no `return` and no `discard` is still `TS8021`.

`**` is float-only, as WGSL's `pow` is on both targets: `i32 ** i32` is rejected rather than emitted
as `pow(i32, i32)`, which neither compiler accepts.

`transpose` applies to every matrix shape and `determinant` to the square ones; §40 has the
table.

**Spellings that were removed** (change 0112). An ECMAScript spelling carries every case of each of
these names, so each has one spelling. A call or a read of the removed name is refused in one
sentence that names the one to write (§7):

| Removed | Write |
|---------|-------|
| `arrayLength(xs)` | `xs.length` (§20) |
| `pow(a, b)` | `a ** b` |
| `PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E` | `Math.PI`, `Math.E`, `Math.LN2`, `Math.LN10`, `Math.LOG2E`, `Math.LOG10E` |
| `log10(x)`, `log1p(x)`, `expm1(x)`, `cbrt(x)`, `hypot(a, b)` | `Math.log10(x)`, `Math.log1p(x)`, `Math.expm1(x)`, `Math.cbrt(x)`, `Math.hypot(a, b)` |
| `sum(xs)` | `xs.reduce((a, b) => a + b)` (§63) |
| `any(xs, p)`, `all(xs, p)` | `xs.some(p)`, `xs.every(p)` (§63); `any(v)` and `all(v)` on a bool or a bool vector stay (§27) |
| `none(xs, p)` | `!xs.some(p)` (§63) |

`TAU` stays, since neither ECMAScript nor WGSL has it. A function or a constant the file declares
under one of these names is the file's own (Rule 9.5), so `const PI = Math.PI;` is ordinary
TypeScript for an author who wants the short name.

**A declaration named like a builtin is emitted under another name**, on both targets. WGSL
predeclares its built-in functions, its types and aliases, and the names its own text spells
(`read`, `storage`, `rgba8unorm`), and a module-scope declaration of one hides it for the whole
module: `fn fract` would make every `fract(…)` of the module call the declaration, the ones the
compiler writes included, and a declared `f32` would hide the type in every `x: f32`. GLSL ES 3.00
does not let a program redeclare one of its built-in functions at all; measured on the compile
gate's own WebGL2 context, a module that declares `exp2` or `fwidth` is rejected by ANGLE with

```
ERROR: 0:5: 'exp2' : Name of a built-in function cannot be redeclared as function
```

So each writer emits such a function as `fract_` (`fract_1` when that is taken), and every call
through the declaration with it, while a builtin call keeps the builtin's name: the author's
`Math.pow(a, b)` beside a declared `pow`, and the `fract` of `random(p)`, reach the builtin. A
module that declares and calls `fract`, `pow`, `exp2` and `f32` compiles on Tint and on ANGLE, and
`bool` and `f64` are emitted as `bool_` and `f64_`. An entry named like something WGSL predeclares is
emitted under a fresh name, and the host still creates the pipeline by the name written (D7). The rename shows in the emitted text only: the CPU calls the function
by the name the file gave it.

The same precedence holds for a function handed by its name to a fold, to an array method or to a
function that takes one. `zip(xs, ys, atan2)` beside a declared `atan2` calls the declaration, as a
plain `atan2(a, b)` does and as `zip(xs, ys, fma)` beside a declared `fma` always did. The one name
that cannot be handed over is a value constructor's: `zip(xs, ys, f32)`, `xs.map(u32)` and
`apply(vec3, x)` beside a declaration of the name are refused with the rule named, since a call of
the name is the constructor and no callback is one. A local function or a parameter of the name is
the body's own, and is handed over.

---

## 11. Vector constructors

A `vecN` constructor either **composes** a vector out of parts of its own element type, or
**converts** one whole vector of the same size:

```ts
vec3(a, b, c);        // compose: three f32
vec3(0.5);            // splat
vec4(v3, 1.);         // compose from a vec3 and a scalar
vec4(v2, v2);         // compose from two vec2
vec3f(v);             // convert: v is a vec3u, every component becomes an f32
vec3u(v);             // convert the other way
vec2(gid.xy);         // convert a vec2<u32> swizzle to vec2<f32>
```

The converting form is WGSL's `vecN<T>(e: vecN<S>)` and GLSL ES 3.00's `vec3(uv)`, and the
EDSL's `vec3(v)` builds the same node. It needs exactly one argument, a vector of the
constructor's own size; a vector of another size and a mixed list such as `vec3(v2u, 1.)`
stay rejected, as WGSL rejects them.

The conversion follows **WGSL's** scalar conversion, which is what WebGPU and the CPU oracle
both give you: a float source saturates into an integer target (`vec3u(vec3(-3.2, …))` is
`0`, not `-3`), and `i32` and `u32` are reinterpreted two's-complement. A vector of doubles
converts component by component too, in both directions (§39).

**GLSL ES 3.00 does not promise that, so the GLSL writer does it** (Rule 11.12, change 0027). GLSL
leaves an out-of-range or NaN float→int conversion undefined, and the WebGL2 context the compile
gate uses disagreed with the oracle on exactly those inputs: measured against an RGBA32UI target,
`uvec3(vec3(1e30)).x` read back `0` where the oracle gives `4294967040`, `ivec3(vec3(1e30)).x`
read `-2147483648` where the oracle gives `2147483520`, and `uvec3(vec3(NaN)).x` read `2147483648`
where the oracle gives `0`. A conversion from a float is now spelled through `_f2i` or `_f2u`,
which clamp to the largest integers an `f32` holds in the target's range and turn NaN into 0, so
every source but NaN converts the same way on every target, and nothing needs clamping first. An
integer source is reinterpreted as it was.

The writer leaves the helper out of a scalar conversion where the compiler proves that the source
is a number in the target's range: `u32(f32(i) * 0.5)` with a counter `i` of a `for` loop is
`uint((float(i) * 0.5))`. A value that a varying, a uniform or a texture gives can be NaN, and a
`clamp` does not remove a NaN, so `u32(clamp(uv.x, 0., 9.))` keeps the helper. So do a vector
conversion, a conversion under `floatPrecision: 'mediump'`, and each one of `emitGlslFragment`,
whose host states the precision.

A NaN source has no one answer: WGSL leaves its conversion indeterminate. The oracle and the GLSL
writer give 0, and the WebGPU adapter the compile gate uses gave `i32(NaN)` the least `i32` and
`u32(NaN)` 0.

---

## 12. Module constants

A top-level `const` is a module-scope shader constant. A scalar one folds to a single value
at declaration; a **vector or array** one carries its value as an expression every backend
emits and evaluates:

```ts
"use typeshade";

const PI2: f32 = 6.28318; // scalar, as before
const UP = vec3(0., 1., 0.); // → const UP: vec3<f32> = vec3<f32>(0.0, 1.0, 0.0);
const SKY: vec4 = vec4(0.4, 0.6, 0.9, 1.);
const XS: array<f32, 3> = array<f32, 3>(1., 2., 3.);
const PAL = array<vec4, 2>(vec4(1., 0., 0., 1.), vec4(0., 1., 0., 1.));
const K: f32 = 2.;
const V = vec3(K, K, K); // an earlier const is a valid component

export function pick(i: i32): vec4 {
  return PAL[i] * K + vec4(UP, PI2) + vec4(V, XS[0]) + SKY;
}
```

A constant whose value needs the shader to run (`const K: f32 = sqrt(-1.)`) has no value at declaration;
each function that reads it computes it.

**A constant of a written number has no fixed type** (Rules 5.1 and 5.2, change 0134). A
`const` with no annotation whose initializer is written numbers, or `+`, `-`, `*` and `/` over
written numbers and such constants, takes its type where it is read. An integer-written one is
an `i32`, a `u32`, an `f32` or an `f64` at each read. A float-written one (`const C = 0.1`) is
an `f32` or an `f64`. A constant of `Math` and the language's own `TAU` count as float-written
numbers, so `const DEG = Math.PI / 180` is one. Each read takes the type the written number would take in the
same place:

```ts
"use typeshade";

const K = 3;
const N = 8;
const C = 0.1;
const M = K * 2; // a constant of no fixed type too; its value is ECMAScript's, 6

export function sum(vi: u32, x: f32, d: f64, xs: array<f32, 8>): f32 {
  let a = 0.;
  for (let j = 0; j < N; j++) {
    a += xs[j]; // N is an i32 beside j
  }
  const n = vi * K + u32(M); // K is 3u here; u32(M) converts the written number, 6u
  return a + x * K + f32(d * C) + f32(n); // K is an f32 here; C carries the full double
}
```

The emitted text keeps the declaration `const K: f32 = 3.0;`, and a read that takes `f32`
names it. A read of another type writes the value: `vi * 3u`. So a constant that `f32` does
not hold exactly is read at its exact value through a conversion or beside an `f64`:
`const PRIME = 2654435761; vi * u32(PRIME)` multiplies by `2654435761u`. To keep the `f32`
value, write the type: `const PRIME: f32 = 2654435761`. A function-local `const` and a static
field that no code writes follow the same rule. §13 gives the rule for a `/` over such a
constant.

The value must be **constant**: a literal, a **whole** constant declared earlier in the file,
a constructor over those, arithmetic over those, or a **math
builtin** over those (`const K: f32 = sin(1.)`, `const UP: vec3 = normalize(vec3(1., 1., 0.))`,
`const N: i32 = max(i32(4), 8)`). An integer constant must still have a value at compile time: `const N: i32 = i32(sqrt(-1.))` is refused, since a conversion to an integer is no math builtin over constants. A typed integer divisor that is zero folds: `const K: i32 = i32(7) / 0` is 7. A float division or remainder by a constant zero compiles in a module constant: each function that reads it computes it when the shader runs (§22). A constant of doubles is the exception (below). Except for a constant of doubles, described below, a constant that calls a builtin is emitted as the call, since
a builtin over constants is a constant expression in WGSL and in GLSL ES 3.00, so the GPU
computes its own `sin(1.0)`; the front end still knows the value, so an integer one can bound
a loop, and the CPU oracle computes the same call. A constant whose call Rule 11.27 binds in a function is the exception: it is emitted as a `let` in each function that reads it, and the front end holds no value for it. On GLSL ES 3.00, an operation that the writer spells with a helper function
(a bit builtin, some integer `/` and `%`, and a conversion of an `f32` to an integer) is no constant expression, so the GLSL holds its value:
`const K = countOneBits(7);` is `const int K = 3;`. A conversion of a float computation (`i32(round(2.5))`, `i32(A * 900.)` with `const A: f32 = 0.13`) is not held as a value, since it depends on the rounding of the device: each function that reads the constant computes it. A module variable that starts from such a constant is not supported yet on GLSL ES 3.00. The annotation has to agree with the call's
type: `const K: i32 = floor(2.7)` is refused, since the emitted line would carry both. It may
not call a declared function or a derivative (`fwidth`, `dpdx`, `dpdy`), read a resource, or
take a component, field or element — `vec3(UP.x, 0., 0.)` is refused even though both writers
would fold it. `XS.length` is a constant too, so an array constant can bound a loop. An array
**of arrays** is not supported yet in a module constant (Rule 1.2). The GLSL backend does not
flatten it. Write one `array<f32, 4>` indexed by `row * width + column`.

A scalar constant's value has to be one its declared type can spell, and that is checked on
the declaration. An `i32` or `u32` one must be a whole number inside its 32-bit range; a `bool`
one takes `true`, `false`, `1` or `0`, and a number that is neither
([#64](https://github.com/typeshade/typeshade/issues/64)) is refused where it is written rather
than reaching the writer, which has only the file's `"use typeshade"` directive to point at.

An **integer** earlier const is a valid component too, since #17 landed: `const N: i32 = 4`
followed by `const NV = vec3i(N, N, N)` emits `const N: i32 = 4;` and
`const NV: vec3<i32> = vec3<i32>(N, N, N);`. Before that fix the backend's `emitConst` spelled
every scalar constant with a float literal (`4.0`), which is why this section once limited the
rule to `f32` components.

This is the same declaration the EDSL's `constExpr(name, type, node)` produces — one
`ConstDecl` with its `valueExpr` filled.

A struct-valued constant is accepted as the next paragraph says, and a matrix-valued one with
§40's constructors: `const M: mat2 = mat2(vec2(1., 0.), vec2(0., 1.))` emits
`const M: mat2x2<f32> = mat2x2<f32>(…);`.

---

A module const of a struct type takes the struct its annotation names, the way a `const p: P =
{ ... }` inside a function already did (§16). That is what lets two structs of one shape be told
apart at module scope, where the field names alone cannot answer:

```ts
const ORIGIN: P = { x: 0., y: 1. }; // → const ORIGIN: P = P(0.0, 1.0);
```

### `f64` constants

An `f64` module constant folds to a JavaScript double for the CPU and a literal pair of
`f32` words for both GPU targets (Rule 6.3, change 0123). A builtin in this initializer is
evaluated at compile time through the oracle's definition; an emulation helper cannot be
called at module scope. Every builtin of §39 may stand in it, and its refusals apply. A constant
that holds doubles in a vector, a matrix, a list or a struct folds component by component:

```ts
"use typeshade";

const TAU: f64 = 2 * Math.PI;
const HALF: f64 = TAU / 2;
const ROOT: f64 = sqrt(f64(2));
const NARROW: f32 = 0.1;
const WIDE = f64(NARROW);
const ORIGIN: vec2f64 = vec2f64(127.0276, 37.4979);

export function phase(x: f64, p: vec2f64): f64 {
  return x / TAU + HALF + ROOT + WIDE + length(p - ORIGIN);
}
```

Numeric literals and `Math` constants in a literal-only `f64` expression keep the double, a
builtin's arguments included: `f64(1 / 3)` is the JavaScript value of `1 / 3`, and
`f64(sin(0.1))` is `Math.sin(0.1)`, as `const S: f64 = sin(0.1)` is. A written `f32(...)` establishes a rounding
boundary, even inside parentheses or unary minus. Within this initializer, `f32` arithmetic
and builtin calls round their operands and results to `f32` at each operation or call.
`f64(f32(0.1))` therefore stores `Math.fround(0.1)`. With `const A: f32 = 16777216`,
`f64((A + 1) - A)` stores zero. Widening preserves that rounded value, and subsequent `f64`
arithmetic uses double precision. These rules apply to a module constant. In a function, an `f32`
expression is evaluated when the shader runs, and an `f64` expression of written numbers and
module constants is folded to its double in the same way (§39).

An earlier scalar constant supplies its **recorded compile-time value**, rounded to `f32`
when its type is `f32`. This does not re-evaluate its retained builtin expression as the GPU
does. For example, with `A` above and `const B: f32 = abs((A + 1) - A)`, the existing collector
records `B` as 1 for the oracle, while a GPU may compute its typed `f32` expression as zero.
The new `const C = f64(B)` folds the recorded value to 1. If the runtime GPU evaluation is
required, perform the conversion inside the function instead of declaring a new module constant.

The final double of a scalar `f64` constant and both words produced by the existing split must be
finite; an out-of-range or nonfinite result is `TS8003` at the declaration. This gives the
significand of the emulation, not binary64's exponent range. Tiny values follow the existing
split's underflow behavior. The CPU preserves negative zero; the GPU zero sign is not guaranteed.
A division or remainder by a proven zero in a scalar `f64` constant gets the "not supported yet"
refusal of §22.

A vector, a matrix, a list or a struct with a double that has no finite pair compiles, and so does
an `f32` constant that narrows one. Each function that reads the constant computes it when the
shader runs (Rule 6.3), as it does for an `f32` operation past the range (§22):
`const FAR: vec2f64 = vec2f64(1e30, 1.) * 1e30;` is an infinity and `1e30` on the GPU.

Declared-function calls, resources, field or element reads and nonconstant operands retain their
refusals. Namespace constants and unwritten static fields (§26) use the same rules.

### A `Math` member bound to a name

A top-level `const` whose value is `Math` with an object pattern, or a `Math` member, binds each
name to that member (Rule 6.3, change 0113). It declares no module constant:

```ts
const { sqrt, sin, PI } = Math;
const { abs: a } = Math;
const s = Math.cbrt;

export function f(x: f32): f32 {
  return sqrt(a(x)) + sin(x) * PI + s(x);
}
```

A bound name is an alias, not a value. A call of a name bound to a function member is the call
of that member, and lowers as `Math.sqrt(x)` does (Rule 9.4). A name bound to a constant member
(`PI`, `E`, `LN2`, `LN10`, `LOG2E`, `LOG10E`, `SQRT2`, `SQRT1_2`) is that constant, an inlined
`f32` literal. No object and no function value exists at run time, and the WGSL, the GLSL and the
CPU oracle are what the `Math.member` spelling gives. A module-scope binding is visible in the
whole file; the same `const` in a function body is visible in its block. The bound name takes the
signatures of the member, the ones the ambient `MathObject` declares.

A bound name is a declaration of the file, so it hides the builtin of its name in its scope (Rule
9.5). After `const { sqrt } = Math`, `sqrt(v)` on a `vec3` is refused, in the compiler and in the
editor, since `Math.sqrt` takes a scalar:

```text
"sqrt" here is Math.sqrt, which takes a scalar; leave sqrt out of the pattern to call the builtin, which takes a vector.
```

The refusals, each one sentence in both halves (§14 gives the sentences for a struct): a `let`
of a function member (`let { sqrt } = Math`, `let s = Math.sqrt`), since a `let` would hold a
function value (`TS8099`); a rest element and a default (`TS8099`); a member `Math` does not have
(`TS8022`); an assignment pattern (`TS8099`); an `export` of a bound member (`TS8014`), which no
other module can import; and a member handed to a function that takes one, `ap(Math.sqrt, x)`
(`TS8099`). A `let` of a constant member copies the number, as `let p = Math.PI` does, in a
function body. `console` and every other object stay refused.

### `enum`

A numeric `enum` is a set of named integer constants, which is exactly what a module constant
is, so each member is one (roadmap 0.3 item T1,
[#92](https://github.com/typeshade/typeshade/issues/92)):

```ts
enum Mode {
  Flat,
  Shaded,
  Wire,
}

enum Flag {
  None = 0,
  Lit = 1 << 0,
  Shadow = 1 << 1,
  Both = Lit | Shadow,
}
```

emits `const Mode_Flat: i32 = 0;` through `const Mode_Wire: i32 = 2;`, and `const Flag_Both:
i32 = 3;`. The values are TypeScript's own: a member counts one up from the one before it, an
explicit initializer sets the count, and a member may name one declared before it. A bare
member name means nothing outside the enum body, as in TypeScript. `const enum` is the same
here, since the members are constants either way.

`Mode.Shaded` reads the constant, the enum's name as a type is `i32`, and a member may bound a
`for` loop and stand in a `switch` case, because a constant is what those need. A member has no
written type, so beside a `u32`, or where a `u32` is declared, it is read as its value (§13):
`w & Flag.Shadow` with a `u32` `w` is `w & 2u`, and so is a tree of members,
`w & (Flag.Lit | Flag.Shadow)`. A negative member stays refused there, and a variable, a
parameter or an annotated constant of the enum's type is an `i32`. A `<<`, `>>`,
`&`, `|` or `^` over two whole numbers folds now, which is what makes the bit-flag form above
a constant.

Refused, with the reason: a **string** member, which no GPU type holds; a value this cannot
compute to a whole number; a value outside an `i32`; and a `declare enum`, which has no members
to emit. Reading a member the enum does not declare says so.

## 13. Integer literals

A number written without a decimal point takes the type the position around it **declares**.
It is WGSL's abstract-integer rule, narrowed to the places where a type is actually stated:

```ts
"use typeshade";

const N: u32 = 16; // the declared type — on the IR; see the note below

class Id {
  id: u32;
}

export function g(a: i32): i32 {
  return a;
}

export function positions(i: i32, c: bool, xs: array<f32, 4>): u32 {
  let j: i32 = -1; // the declared type, sign and all
  let x: u32 = N; // the assignment target's type…
  x = 2; // …here
  const s: Id = { id: 0 }; // the struct field's type
  const v = vec3u(1, 2, 3); // the constructor's element type
  const t: u32 = c ? 1 : 2; // through both arms, from the position around it
  let acc = 0.;
  for (let k = 0; k < 4; k++) {
    // i32, the type an induction variable must have
    acc += xs[0]; // an index is an i32
  }
  return u32(g(1) + j) + x + s.id + v.x + t + u32(acc) + u32(min(i, 4));
  //         ^ the parameter's type              ^ the kind of the call's other arguments
}

export function ret(): u32 {
  return 0; // the declared return type
}
```

Only a declared **integer** type changes anything. In every float position the literal stays
an `f32` exactly as before — `g(2)` where `g` takes an `f32` is `g(2.0)`, `mix(a, b, 1)` is
`mix(a, b, 1.0)`, and a call whose arguments are all written numbers (`min(1, 2)`) is
untouched.

A minus sign in front of a literal is part of the literal for this purpose. `let j: i32 = -1`
and `for (let j: i32 = -1; …)` take `i32` the way `let j: i32 = 1` does; the negative form used
to be told to cast an integer the author had already written, and inside a `for` init it emitted
`var j: i32 = -1.0`, which no backend accepts (issue #40).

A declaration is the one position with a carve-out, kept from before this item: a single
literal written as a float but valued as a whole number takes the declared integer type there,
so `let y: i32 = 0.`, `let y: u32 = 0.`, `let y: i32 = 1e3` and `for (let k: u32 = 0.; …)`
compile as they always did. Only a single literal does. `let y: i32 = 2.5 + 0.5` and
`let y: i32 = -1.` are the mismatches they always were, and `let y: i32 = 1.5` is reported at
the source where it used to fail in the backend. A return, an argument and a field never had
the carve-out.

Two classes of emitted text move with this item, and neither was a program before: an integer
literal beside an integer peer in a builtin call (`min(i, 4.0)` is `min(i, 4u)` now), and a
`for` init that spelled a float literal into an integer `var` (`for (var k: i32 = -1.0; …)`
is `-1` now).

A literal that is not an integer stays what it is and is diagnosed against the declared type:
`return 1.5` in a `u32` function is still a type mismatch, and so is passing an `i32` value
where a `u32` is declared. There is no implicit conversion between types. Only a literal has no
type of its own until something states one, and a named integer constant with no written type
is read as its value beside a `u32` (below).

One name converts itself: the counter of a `for` whose header writes no type. It is an integer, and
it is read as `f32(i)` where a float is wanted, so `s += i * 0.5` and `vec2f(i, 0.)` compile (change
0207). §17 gives the places and the forms that stay refused.

Three edges of the rule, each of which the diagnostics still cover:

- **It is about how the number is WRITTEN, not what it folds to.** `return 2 + 3` in a `u32`
  function is `return 5u;`, but `return 2.5 + 0.5` is a type mismatch — every leaf of the
  arithmetic has to be an integer literal, or a constant whose value is written as one.
- **The value has to fit.** `return -1` in a `u32` function, or `2147483648` in an `i32` one,
  is not retyped, and is reported at the literal as TS8003 *The value has to fit: -1 is outside
  u32, which holds 0 to 4294967295 (§13).* The same sentence covers every declared position
  above: a declaration, an assignment, a `for` init, a return, an argument, a struct field, a
  vector constructor's element and a conditional's arm. A compound assignment refuses such a
  literal with this sentence too: `a += 4294967295` and `a |= 4294967295` with an `i32` `a`, as
  `-=`, `*=`, `/=`, `%=`, `&=` and `^=` do. An array element keeps §18's element
  message, and a module `const` its own range message.
- **A written number in a builtin call's FIRST argument takes an integer peer's kind (#57).**
  An intrinsic's result type is its first argument's, and until roadmap 0.2 item 9 that position
  was never retargeted, so `min(1, i)` with an `i32` `i` typed the call `f32` and emitted
  `min(1.0, i)`, which WGSL does not accept. Now the first argument that is not a written number
  decides: `min(1, i)` is an `i32` call and `clamp(0, i, 10)` a `u32` one for a `u32` `i`, as
  `min(i, 4)` already was. A float peer changes nothing, and a builtin with no integer form
  (`pow(2, i)`) keeps its `f32` first argument, so the argument check (TS8036) names `i` as the
  odd one out.

**A named integer constant with no written type is read as its value beside a `u32`.** A
`const` over a shift or a bit operator is an `i32` constant, and so is an enum member (§12). The
author wrote no type on either, so a `u32` peer or a declared `u32` reads the number:

```ts
"use typeshade";

const MASK = (1 << 7) - 1;

enum Flag {
  Lit = 1 << 0,
  Shadow = 1 << 1,
}

export function flags(w: u32): u32 {
  const both = Flag.Lit | Flag.Shadow;
  return (w & MASK) + (w & both) + max(w, Flag.Shadow); // 127u, 3u and 2u
}
```

It holds for a constant at module scope, in a function, in a namespace, in another file or as a
static field that no code writes, and for `+`, `-`, `*`, `~`, a unary minus and the bit and shift
operators over such constants. A negative value (`1 << 31`, `~0`) is not a `u32` and stays
refused, named or inline; write `u32(…)` for its bits. A tree over such constants whose value is
past an `i32` (`BIG + BIG` with `const BIG = 1 << 30`) is refused in both forms too. `const S: i32 = 127` states its type, so
`w & S` stays refused. Beside an `f32`, `x * MASK` stays refused. A division of two constants
(`MASK / 2`) is an integer division where a `u32` is declared, and stays refused as an argument
beside a `u32`, `max(w, MASK / 2)`. Where that divisor is a constant that a bit or shift operator
makes and its value is 0 (`const NONE = 1 & 2`), the quotient is 0, as it is for an `i32`. A
division of two constants of which one is an enum member (`Flag.Shadow / 2`) is an `i32` and is
not supported yet where a `u32` is declared; `w / Flag.Shadow` with a `u32` `w` is `w / 2u`.
In an expression that reads an inherited static
field which a subclass replaces, such a constant can stay refused beside a `u32`: write `u32(…)`.
A compound assignment to a variable with no
written type (`let r = w; r += MASK`) is not supported yet: write `let r: u32 = w`.

`const N: u32 = 16` emits `const N: u32 = 16u;`. That was not true when this section was
written — the backend spelled every scalar constant with a float literal, so the line read
`const N: u32 = 16.0;`, which is the half issues #13 and #17 were about — and it has been true
since they landed.

**A local integer literal can take its type from declared uses (changes 0036 and 0037, #429).**
An unannotated function-local `let` or `const` initialized by an integer-written literal
can take `i32` or `u32` from direct calls to declared, nongeneric functions, constructor
arguments, instance or static method arguments, and explicitly typed initialization or
simple assignment:

```ts
function objectId(index: i32): i32 {
  return index;
}
function selectedObject(): i32 {
  let objectIndex = -1;
  return objectId(objectIndex);
}
```

`objectIndex` is `i32`. Parentheses and a leading minus are part of an integer-written
literal. A shadowed local is a separate declaration, and a call from a closure can establish
the outer local's type. Uses that demand conflicting concrete types, such as `i32` and
`f32`, are refused with `TS8003`: write an annotation and cast the arguments that need
another type. The initializer still has to fit the chosen integer type. Explicit annotations,
casts, float-written initializers and loop induction variables keep their existing rules. A
`const` of a written number is a constant of no fixed type (below, and §12). For `new Hit(objectIndex)` or `hit.accept(objectIndex)`, the declared
parameter supplies the same demand. An inherited constructor or method supplies its
signature; an override supplies its own. `let selected: i32 = objectIndex` and
`selected = objectIndex` take the explicitly typed destination's demand. Conversely,
`objectIndex = hit.objectIndex` takes `i32` when the resolved field explicitly declares
`i32` independently of the local. A shadowing class or receiver binding cannot name the outer
declaration. An unresolved generic parameter such as `index: T` states no type.

**A `const` of a written number takes its type at each read** (Rules 5.1 and 5.2, change 0134;
§12 shows the forms). `const k = 1` in a function, `const K = 3` at module scope and a static
field that no code writes are read as the written number is: `vi * K` is `vi * 3u`, `x * K`
is an `f32` product, and `xs[K]` is an index. A `/` needs one more rule, because a written
`7 / 2` is `3.5` and an integer division is `3`. A `/` is an integer division only when one
operand has an integer type the author wrote. So `vi / K` with a `u32` `vi` divides integers,
and `x / K` with an `f32` `x` divides floats. A `/` whose operands have no declared type is
refused where another line reads the constant it reaches as an integer:

```ts
const N = 8;
const HALF = N / 2; // refused when a loop bound reads N as an i32
// TS8003: "N" is an i32 where another line reads it, and no operand of "N / 2" has a declared
// type, so the "/" does not say which division it is. Write "f32(N) / 2" for the float
// division.
```

A value keeps where it came from (Amendment A3 of change 0134). A value computed from such a
constant carries its origin through every expression and binding: an operator, a builtin
(`max(k, 1)`, `Math.max(k, 1)`, `select(1, k, c)`), `as`, `!`, a conditional, a member
(`vec2(k, 1).x`), a derived constant (`const M = N * 2`), a `let` (`let y = N`) or a pattern
binding (`const [a, b] = [N, 1]`), a variable that a closure captures, the start of a loop
counter, and a call of a function, a method, a getter or a closure that writes no result type
and returns such a value. A generic function's parameter declares no type, so `id(k) / 2` is
refused. A value loses the origin only where it passes a declared type: an annotation, a
declared parameter, field or result, a conversion, or a typed constructor (`vec3u(k, 1, 2)`,
Amendment A4). A variable of written numbers alone (`let w = 3`) declares no type either, so
`(k + w) / 2` carries the origin of `k`. The other read is any
place that types the constant an integer: an argument, a typed declaration, a loop bound, an
index, a conversion `i32(N)` or `u32(N)`, and a read in a file that imports the constant. When
only a file that imports the constant reads it so, the refusal stands on that read, with the `/`
as its related place (§68).
`f32(N)` and `f64(N)` are no such read, and a float-written constant (`const C = 7.5`) is never
read as an integer.

A float-written literal or a float-written constant in either operand makes a float division,
which is accepted: `const STEP = 6.283185307179586 / N`, `TAU / N`, `1.0 / W`,
`(N * 0.5) / 2`. A loop counter whose start carries such a constant keeps the type it had
before change 0134: `for (let j = N; …)` keeps the `f32` of the constant's declaration, and
with `const k = 7; h(k);` the start `k + 1` or `Math.max(k, 1)` gives a `u32` counter, the type
its declared uses give `k`. The counter carries the constant, so a `/` over it is refused. A
start through a `let` or a function result takes that value's type, which items 1 and 3 of
change 0134 will infer.

The sentence names one edit, whose type the use of the quotient decides. Where an integer
position reads the quotient (`xs[k / 2]`, `r + k / 2`, `let j: u32 = …`), it names the
constant with the type that position asks (`const k: u32 = 7`), or, where another read asks
another type, the `/` with each value converted to it (`i32(k) / 2`). Anywhere else it names
the `/` with each value converted to `f32`, a bitwise operation converted as a whole
(`f32(k | 1) / 2`). A `/=` names the variable with its type written (`let y: f32 = k`). The
compiler makes the edit of every refused `/` of the module at once and compiles the program
once. It names the edits only when that adds no error. Where they do not compile together
(`h(x + k / 2)` passes an `f32` sum to a `u32`), no refusal of the module names an edit. Each
names the operands to wrap instead, with the types its positions take:
`Write i32(…), u32(…) or f32(…) around "k" to choose the division.`
A `/=` names the variable to declare with a type.
An integer edit of a `/` is named only where the divisor is proven not to be 0, for example a
written integer, a `|` with one that is not 0, or a binding of either that nothing stores again. So with
`let a = 1 << 30; let b = a + a;`, `(b / 7) | 0` names `i32(b)`, and `(b / ii) | 0` names no edit,
since WGSL's `x / 0` is `x` and TypeScript's is not. An `i32` edit of the lowest `i32` by -1 is
named only where a conversion or a bit operator reads it, and an `f32` edit only where its rounding
changes no value that a comparison or an integer conversion reads. Elsewhere the refusal names no
edit, and the refusal of a `/=` names no declaration (#2503, #2504).

A quotient of written integers that is no integer (`(5 | 0) / 2`) is read truncated toward zero
where a position states an integer type (`let j: i32 = (5 | 0) / 2` is 2), and exactly by a
comparison beside a peer that states no type or an `f32` (`(5 | 0) / 2 > 2` is true). A
comparison beside a typed `i32` or `u32` is refused, and the refusal names an edit only where
the comparison keeps its value (the owner's decision of 2026-12-22, #2603). `(5 | 0) / 2 < ii`
names `i32(5 | 0) / 2`, since 2 and 2.5 are below the same integers. `(5 | 0) / 2 > ii` names
the comparison `f32(5 | 0) / 2 > f32(ii)`, since `i32(5 | 0) / 2` gives false for an `ii` of 2.
Where the `f32` quotient is close to an integer for its size, as in `(16777217 | 0) / 2 > ii`,
and where a binding holds the quotient, it can name no edit. The other operand keeps its typed
value: `ii / 2` in `(5 | 0) / 2 > ii / 2` truncates in the edited program as it does elsewhere
(Rule 1.3). Any
other position is refused too. In an integer position the quotient over operands of one integer type is the integer division of that type, and `i32()` and `u32()` convert it as TypeScript does: `u32((-7|0) / 2)` is 4294967293. A quotient of an inferred `i32` and an inferred `u32` operand is refused where `u32()` or `i32()` reads it (Amendment A8 of change 0134). A read through a binding or arithmetic names an edit that gives a wrong value (an open deviation, #1467). Only those two convert it across integer types, so `let j: u32 = a / 2` over `i32` operands stays refused with its edit. A divisor that is zero at run time gives TypeScript's 0 there, not WGSL's `x / 0 = x` (the owner's decisions of 2026-11-17, Amendment A8). A tree over a written number only a `u32` holds is that
`u32`'s bits (`3000000000 | 0` is 3000000000). Beside a typed `u32`, `+ - * & | ^ << ~` read the
bits, which agree with TypeScript's -1294967296 modulo 2^32. Every operation where the two
differ (`/`, `%`, a comparison, `max`, `min`, `clamp`, `abs`, `sign`, `f32()`, `f64()`, `>>` by a
non-constant amount, the compound forms, and an exported function's result), also through a
binding, `?:`, `select`, a function's result (a generic one's included), a module `let`,
arithmetic, a compound assignment and a plain assignment (`a = 3000000000 | 0`), is refused
with a verified edit: `u32(3000000000|0)`, `i32(…)` where the value flows to an `i32` or into
`f32()` or `f64()`, or the conversion of the stored tree for an assignment's target or a constant (`a = u32(3000000000 | 0)`, change 0202). Where no form
compiles and the refusal is the module's only one, the sentence names none. This holds over the truncation above. With `let c = (3000000000|0); let d = c;`, `return d / 7;` in a `u32` result is refused with the edit `u32(d)`, and `u32(d / 7)` with the edit `i32(d)`. An `i32` result or annotation, `f32()` and an operand of another operator (`d / 7 + vi`) keep the refusal of a `/` over integers by inference (the owner's decision of 2026-11-17, Amendment A8). A comparison over such a quotient (`d / 7 > 5`) is refused with the edit `i32(d)`, since that quotient is exact. `d / 7 > f` is refused with no edit. `7 / d < f` is refused with no edit. The edit for `d / 7 + vi` is `u32(i32(d) / 7)`. A refusal whose quotient reaches `u32()` or an index through arithmetic (`u32(d / 7 / 1)`, `xs[d / 1000000000]`) names no edit (Amendment A8). A position that states an integer type refuses a `/` over a signed `i32` tree whose two readings differ, with the edit `i32(…)`. With `let a = 1 << 30; let b = a + a;`, `return i32(b / 7);` in an `i32` result is refused with the edit `i32(b)` (Amendment A8). A division, a remainder, a comparison or an equality between `b` and a typed `i32` is refused too: `b / ii`, `b % ii` and `b < ii`. A comparison of such a quotient beside a typed `i32` is refused (`b / 7 > ii`). Beside a peer that states no type or an `f32`, the comparison is refused too. `b / 7 > 5` and `b / 7 > f` are refused with no edit (Amendment A8, decision (c); #1446). A typed `i32` position that such a tree reaches (`let b: i32 = a + a`, an argument of a parameter `x: i32`) is refused with the edit `i32(…)`, as every written integer type above is (change 0202). The result of `+ - * & | ^ << ~` beside a typed `u32` keeps the two readings, so `f32(a + vi)` with `let a = (0xF0000000|0)` is refused; a mask of low bits makes them agree, and `f32((a + vi) & 0xFF)` is 7. An integer that comes out of a tree, a bit operator over operands with no written type, keeps its wrapped `i32` bits and TypeScript's value through bindings, accumulators, `+ - * <<` and unary minus: `let a = 1 << 31; f32(a + a)` is refused with the edit `i32(a + a)`, unless a constant fold or a constant trip count proves the range, where the variable's stores, its initializer included, run at most 24 times in all. A `&`, `|` or `^` beside a typed `i32` operand has TypeScript's value where the tree's bits are congruent to it modulo 2^32, and is accepted. Such a tree is refused beside a typed `i32` too (`f32(h + h + ii)` with `let h = 1 << 30`), while an integer typed only by its peer (`let s = 0; s += ii`) keeps its WGSL arithmetic (Rule 1.3) (the owner's decisions of 2026-11-16 to 2026-11-18, Amendments A7 and A8). A function with no
written result that returns a bit tree gives a result that is an integer by its bit operator,
and so does a module `const K = 1 | 2`. An exported constant whose own file refuses its quotient keeps the
`f32` its importers read (Amendment A5); any other exported constant is read as it is. Only a type
the author wrote counts as declared: a call's result of any kind, a generic result, a module `let`
and a read of a variable assigned anywhere are integers by inference, refused at `/` and read with
their two readings (the owner's decision of 2026-11-13, E1). A field whose initializer is a
written conversion or value-type constructor (`v = u32(0)`, `p = vec2u(0, 0)`) has a written
type, and a conversion inside a builtin's argument is a written type (`f32(abs(i32(h)))`); `v = 0` has none. A binding or a field with no written type is no typed peer of a tree:
with `let a = (0xF0000000|0)`, `let b = vi; f32(a + b)` and `s.v = vi; f32(a + s.v)` are refused,
and `let b: u32 = vi` is a typed peer. A value the compiler cannot prove is refused, never
accepted: a bound of the walk, a node kind it does not know, a mask over an unproven value, a
destructuring element that a tree reaches, and a field with no written type read beside a tree
or in a position the two readings decide (a type parameter names no class). The sentence is
`The compiler cannot prove that the u32 bits and the TypeScript value of "a + b" agree, so the "f32()" does not say which value it means. Write "i32(a + b)" for the i32 value.`
The sentence states the two readings as numbers only where no variable it involves is reassigned after its declaration. A field with no written type that no tree reaches is read as before: `s.v = 5; f32(s.v / 2)` is
2.5 (the owner's decisions of 2026-11-16 and 2026-11-17, Amendment A7). A tree in a position that takes an
`f32` (`return K`, `K * 0.5`, `vec3(K, 0.5, 1.0)`, `sin(K)`) is refused with the tree named and the
verified edit `f32(K)` (E3). Every edit a refusal names, a `>>`'s and a value form's too, is verified: it compiles with the module's other edits, and the edited program gives TypeScript's value (an edit under `abs` over a nested conversion still does not, an open deviation, #1388). So `f32(abs(h + h))` with `let h = 1 << 30` names no edit, and `abs` over an `i32` the compiler proves to be the `i32` minimum is refused with no edit; `abs` of a run-time `i32` keeps WGSL's rule (the owner's decisions of 2026-11-18). A refusal that names no edit offers no wrap that the structure shows would not choose the
division, and says "Declare the type of the division's operands to choose it." (the owner's
decision of 2026-11-13).
A written integer type that such a tree or a value that carries its two readings reaches (an annotation, a written result type, a typed parameter, a component of an integer vector constructor, a component of an integer vector reached by a store or a compound assignment, a field or an array element whose type is written, reached by a store, an object-literal property, an array-literal element or an array argument, a type assertion `as`, an argument of an atomic builtin, and the stored result of an assignment or a compound assignment to a variable of a written type) holds the bits read as that type; where that differs from TypeScript's value, or the compiler cannot prove that it agrees, the position must be refused with the verified edit `u32(…)` at a `u32` and `i32(…)` at an `i32`, and where the two agree the written type ends the origin (change 0202, OD-13). Each such position gets its own refusal. A refusal over a `Math` call whose argument differs between the two readings names no edit, since the edited program does not give TypeScript's value. A call through a function value or a method is such a position too. A consumer of a value with two readings that differ, or that the compiler cannot prove agree, is refused unless it carries the value to a node the walk follows, makes the two readings one (`u32(…)`, `i32(…)`, a proven `| 0` or mask, or a typed peer or element type at which the two agree) or discards it; a consumer that no rule names is refused
(change 0202, Amendment 4). A conversion makes two readings one only where they are congruent modulo 2^32, proven or
by structure (Rule 5.1): a `+`, `-`, `<<` or bit operator, a `*` within 2^53, `?:`, `select`, a
function of the 32 bits, a stored value that is itself congruent and a value from a store the
compiler cannot read keep it, and `/`, `%`, a
comparison, a float and every other builtin do not, so `u32()` and `i32()` refuse a value
built from them over operands that are not equal integers, as they refuse `firstLeadingBit` or `extractBits` over arguments that do not
agree at their types. A compound assignment's
right side is an operand: `g *= (5 | 0) / 2` is refused as `g = g * ((5 | 0) / 2)` is.

A conversion written on an operand, also inside
its arithmetic (`k / (i32(2) + 1)`), states its type and decides the division, and an exported
function's result is the `f32` the host reads (the owner's decision of
2026-11-12, Amendment A6 of change 0134). A mismatch around the `/` is the refusal said again,
so the mistake is one diagnostic (Rule 12.4).

The quotient's own read is not another read (Amendment A4). `let j: u32 = N / 2` is `4u`, as the written
`8 / 2` is there, and `x * (N / 2)` is the ECMAScript value where no other line reads `N` as an
integer. Arithmetic other than `/` has the written number's value at every read: with `const k
= 7` that an argument reads as a `u32`, `f32(k - 8)` is `-1`.

**A `let` of a written number takes its type from its uses** (Rule 5.1, change 0134;
`docs/owner-decisions.md` OD-7). The declared uses above are not the only ones that count. The
compiler reads every place the value reaches: an operator or a comparison beside a typed peer,
a builtin's typed argument, a constructor argument, an arm of a conditional, a field of an
object literal, a bitwise or shift operand, an index, a `switch` selector, an assignment or a
compound assignment from a typed value, a `return` in a function with a declared result, an
argument of a declared parameter, and another value typed the same way:

```ts
"use typeshade";

export function count(vi: u32, x: f32, xs: array<f32, 8>): f32 {
  let n = 0; // a u32: n += vi
  let m = 0; // a u32: max(m, vi)
  let j = 0; // an i32: xs[j]
  let f = 0; // an i32: f | 4
  let acc = 0; // an f32: acc += x
  n += vi;
  m = max(m, vi);
  j = j + 1;
  f = f | 4;
  acc += x + xs[j];
  return acc + f32(n + m) + f32(f);
}
```

An index, a `switch` selector, a shift and a bitwise operand with no typed peer ask for an
integer of no kind, which is an `i32` unless another use says `u32`. The values are solved
together, so the order of the lines does not matter: `let b = 0; let a = 0; b += a; a += vi;`
makes both a `u32`. Uses that require `i32` and `u32` are refused (`TS8003`) with the
annotation remedy. An integer use and a float use of one value are refused where the float use
stands. The initializer has to fit the type the uses give: `let n = -1; n += vi` is refused.

Where no use decides (`let k = 7; let h = k / 2;`, a value read only through a conversion, a
value no line reads), the compiler chooses `f32` by itself. No default type is part of the
language: an author writes a number as a number.

**A `select` or a conditional of written numbers is such a value too** (Rule 5.1, change 0189).
`select(0, 1, c)` and `c ? 0 : 1` are written numbers where both arms are: an integer-written
literal, a constant of no fixed type, another such function-local `let` or `const`, `+`, `-`, `*` and `/` over those, or
another `select` or `?:`. The condition is no part of it. An unannotated function-local `let` or
`const` that one of them initializes, an element of a list in a function, and the result of a
function that writes no result type (§14) take their type from their uses, as `let k = 0` does:

```ts
"use typeshade";

export function layer(far: boolean, n: i32): i32 {
  let a = select(0, 1, far); // an i32: it is read as one below
  const i: i32 = a;
  return i + n;
}
```

An arm that has a written type (`select(0, n, c)`), a float-written arm (`select(0, 1.5, c)`)
and an arm that is a call or a conversion make the value as it was: the type of the arm. Where no
use decides, the value is an `f32`. A module variable, a static field that code writes and a
class field initialized by a `select` or a `?:` stay refused (`TS8033`, `TS8010`).

A `/` or a `/=` is an integer division only when one operand has an integer type the author
wrote. Where every operand is an integer by inference, it is refused, with the one edit that
compiles, as for a constant above:

```ts
let k = 7;
h(k); // h(a: u32): k is a u32 by its uses
return r + k / 2;
// TS8003: "k" is a u32 where another line reads it, and no operand of "k / 2" has a declared
// type, so the "/" does not say which division it is. Write "let k: u32 = 7" for the integer
// division.
```

`vi / k` with a declared `u32` `vi` is an integer division, as `vi / 7` is.

The counter of a counted `for` keeps its rule (an `i32`, or a `u32` against a `u32` bound; §9).
The counter of a `for` that is not counted is such a `let`: in
`for (let j = 0; ; j++) { a += j; … }` with an `f32` `a`, `j` is an `f32`. Where no use gives
such a counter a type, a `/` over it is refused: the counter was an `i32` before change 0134,
and the `/` does not say which division it is (the owner's decision of 2026-11-11).

```ts
for (let j = 0; ; j++) { a += f32(j / 2); if (j > 5) { break; } }
// TS8003: "j" is the counter of a "for" that is not counted, and no use gives it a type. No
// operand of "j / 2" has a declared type, so the "/" does not say which division it is. Write
// "f32(j) / 2" for the float division.
```

`let j: i32 = 0` keeps the integer division.

A counted `for` whose bound or start is such a `let` counts in the type the `let`'s other uses
give it. The counter's own default type does not decide the `let`:
`let n = 0; n += vi; for (let j = 0; j < n; j++)` makes `n`, and `j`, a `u32`.

A counter that starts at such a `let` takes the type the counter's own uses give it:
`let y = k; for (let j = y; j < 8; j++) { h(j); }` makes `y`, and `j`, a `u32`. A `let` of a
constant that is a written integer (`let y = k`) is such a `let`. A function that writes no
result type and returns a value over a function-local constant returns the type that value had
before change 0134: `function g() { const k = 7; h(k); return k; }` returns a `u32`, so
`xs[g()]` compiles.

A module variable (§24), a static field that code writes, a class field (§26) and the result of a
function of the file that returns a written integer or such a value (§14) take their type from
their uses in the same way. A `/` over one of them that only inference made an integer is refused
with the edit that compiles, as above.
`u32()` and `i32()` of an `f32` that the compiler chose, because nothing decides the type of the
`let`, read it as TypeScript's ToUint32 and ToInt32 do and wrap (change 0134 Amendment A9, issue
#1353). With `let k = 5; k -= 8;`, `u32(k)` is 4294967293 and `i32(k)` is -3. The conversion
truncates toward zero, then wraps modulo 2^32, on the `f32` value that the program computes.
Arithmetic, a builtin or a conditional over such values and written numbers (`u32(k * 2)`) is read
the same way. A written number may have a decimal point there: `u32(k + 0.5)` wraps.

A name that takes its type from such a value is one too (change 0134 Amendment A13, issue #1510):

- a copy, and a copy of a copy: `u32(j)` is 4294967293 after `let j = k`;
- a destructured name: `let [a, b] = [5, 6]`, and a field pattern over such a field;
- a list of such values, and its elements;
- a name in a closure, and a field or a captured name of an object literal;
- the result of a function with no written result, whose first `return` decides.

The declaration decides this. A later store of an author's `f32` into `j` does not change it, as it
does not for `k`. A local declared `number` states no GPU type, and `as`, `satisfies` and `!`
convert nothing, so none of them changes the origin. Amendment A13 lists the forms that are not
read this way yet, such as a parameter with no written type.

An `f32` that the author typed, or declared with a written float, keeps the saturating conversion of
the targets. An expression that takes its value from one keeps it too. `u32(f - 10.0)` with `f: f32` is 0, and
`u32(j)` is 0 after `let j = k + f`, `let j: f32 = k` and `let j = 5.0; j -= 8`.
`compile(source, { deprecations: true })` stays as the mechanism of Rule 13.10 and reports
nothing until a window opens (`RELEASING.md` §7).

## 14. TypeScript shapes the parser already had

Parameters and written or inferred results may include null (§76, change 0098). A `?`
parameter adds undefined to its type; a null default is accepted when the type admits null.


A value parameter may be reassigned whole (`a = value`, `a += value`, an integer `a++`).
The compiler initializes a mutable local from the immutable GPU input and resolves body
reads and writes to it, so the caller's argument stays unchanged (Rule 8.8). A closure
writing the parameter shares that local. A whole-rebound vector, struct or fixed array
also permits writes to the local's components, fields or elements. A parameter without a
whole write keeps its existing read-only place restriction; resource handles and a kernel
function's reference-backed arrays do not become local copies.

An object parameter that a function of the file or of a namespace writes takes no copy: it is
the caller's object, and the call passes the object itself (§70, change 0142). The author
writes no mark. A method, a constructor, an accessor, an entry, a local function and a generic
function still take values at stage 1, and a write through an object parameter of one is
`TS8018`. A local function captures a written object parameter as it captures any variable, and
writes the caller's object through it (§70).

Four ordinary TypeScript shapes that the grammar admits and the language now lowers (one of
them, the object-literal shorthand, is an expression rather than a statement).
None of them is a new operation: `Stmt.var.init` has always been optional, `assignOp` has
always taken any `BinOp`, `construct` does not record how a field was spelled, and `switch`
was already lowered; only the source language refused them.

```ts
"use typeshade";

const PALETTE_WARM = 1.;

export function band(seed: i32, t: f32): vec3 {
  let bits: i32 = seed;
  bits <<= 1;
  bits &= 3;
  bits |= 0;
  bits ^= 0;
  bits >>= 0;

  let rgb: vec3;
  rgb = vec3(0., 0., 0.);
  switch (bits) {
    case 0:
      rgb = vec3(0.1, 0.1, 0.12);
      break;
    case 1: {
      if (t > 0.5) {
        rgb = vec3(PALETTE_WARM, 0.55, 0.2);
        break;
      }
      rgb = vec3(0.5, 0.3, 0.1);
      break;
    }
    default:
      rgb = vec3(0.85, 0.85, 0.9);
  }
  return rgb;
}
```

**`let x: f32` with no initializer** declares a mutable local and leaves the value for a
later assignment: WGSL's `var x: f32;`, GLSL's `float x = 0.0;`, and the EDSL's `Var(f32T)`.
The annotation is what carries the type, so it is required; a `const` still needs its value. A
read before the local is assigned on every path is refused with `TS8075`, by TypeScript's rule
for its TS2454, which the editor shows in TypeScript's place (Rule 7.6): `x += 1.`, `x.y = 1.`
and `x[0] = 1.` read `x` and assign nothing, and an assignment inside a local function does not
count outside it. No call assigns the local: a function returns a value, and the caller assigns it (§70). Every target starts the local at the zero of its
type all the same: WGSL and both CPU backends always did (`0.`, `false` for a `bool`, an array of
zeros, and a struct with every field zeroed, recursively), and GLSL ES 3.00 writes the zero as
the initializer, where it left the value undefined.

**`&=`, `|=`, `^=`, `<<=`, `>>=`** compound the bitwise operators onto an `i32` or `u32`
target. For `&=`, `|=` and `^=` the right-hand side takes the target's type (`y &= 3` on a
`u32` is `y &= 3u`) and must have it. A SHIFT amount is a `u32` whatever the target is, which
is WGSL's only scalar overload: `y <<= 1` emits `y <<= 1u`, and an `i32` amount is passed
through the `u32(...)` cast rather than refused (`y <<= k` emits `y <<= u32(k)`). A shift amount
outside 0 to 31, a negative one included, is taken modulo 32 (§22). `&=`, `|=` and `^=` refuse a
negative value on a `u32` target. A float target is refused
here; `>>>=`, like `>>>`, is not supported.

**`{ pos, uv }`** is the shorthand for `{ pos: pos, uv: uv }` and builds the identical
struct; the shape `return { pos, uv }` is naturally written in.

**`switch`** takes the `break` TypeScript requires at the end of a case. It is dropped in
lowering, because the IR switch does not fall through and each backend writes its own case
terminator; a `break` that leaves a case _early_ is kept and emitted. A case label is an
integer constant: a literal, a negative literal, or a module `const`. A label has to fit the
selector, so `case -1:` is refused for a `u32` one, and a label may appear only once: two
that fold to the same number (`case 2:` beside `case 1 + 1:`) is an error here rather than at
the backend. Two labels on one body (`case 0: case 1:`) are one clause with two selectors
(§52), and `continue` in a `switch` that no loop encloses is refused.

**A case body must not fall through.** The IR switch has no fall-through and neither does
WGSL's, so a body whose end is reachable cannot mean here what it means in TypeScript, which
carries on into the next case. It is refused at its label, `TS8017`:

```
switch case 2 falls through into the next case: TypeScript runs both bodies, and WGSL runs
only this one. End it with "break", or repeat the shared statements in each case.
```

`case 2: { if (c) { …; break } x = … }` is refused this way, since the `if` leaves on one path
only; so is a `default:` above a case, and a `case` whose only `break` is inside a loop,
which leaves the loop. Whether the end is reachable is TypeScript's own reachability, the one
`tsc` applies with `noFallthroughCasesInSwitch`. The last clause needs no `break`, and neither
does a clause that runs on only into empty clauses at the end of the switch, since TypeScript
runs nothing more there either. An author porting from WGSL, whose cases need no `break`,
writes one per case (§52, #202).

**One emit change, and the only one in this section.** `break` at the end of a case inside a
loop was already accepted before this item, since the enclosing loop made it legal, and it
reached the backends as a statement: WGSL emitted `case 0: { r = 1.0; break; }` and GLSL
`r = 1.0; break; break;`. Both are valid programs, and both now lose that trailing `break`,
because the drop is what makes a case body mean the same thing inside a loop and outside one.
The behaviour is identical on all three backends; only the text is one statement shorter.

### A claim about a type emits nothing

`x as T`, `<T>x`, `x as const`, `x satisfies T` and `x!` are claims TypeScript makes about a
type, not conversions, so each emits exactly what its operand emits (roadmap 0.3 item T7,
[#92](https://github.com/typeshade/typeshade/issues/92)):

```ts
const K = 3. as const;
const half = 0.5 as f32;
const v = <vec2>vec2(1., 2.);
const p = { x: 1., y: 2. } satisfies P;
const x = u!.x;
```

The claimed type is the contextual type for what it wraps, so `satisfies P` names the struct an
object literal builds, exactly as an annotation does.

A claim that names a type the operand does not have is refused, because `as` emits nothing and
the value would then travel under a name it does not have:

```
"as" states a type, it does not convert: "0.5 as i32" is f32, not i32. Write i32(...) to
convert, or drop the "as".
```

That is TypeScript's own meaning of `as`, said at the one place where letting it pass would
produce a program whose types disagree with its emit.

### A destructuring declaration is the reads it stands for

`const { x, y } = v` is the two reads it abbreviates, so it lowers to one declaration per name,
in the order written (roadmap 0.3 item T7,
[#92](https://github.com/typeshade/typeshade/issues/92)). Both shapes a shader has fields on can
be read this way: a struct, by field name, and a vector, by component name or by a swizzle.

```ts
const { x, y: b } = uv;          // let x = uv.x;  let b = uv.y;
const { xy } = uv;               // let xy = uv.xy;
const { a, k } = u;              // let a = u.a;   let k = u.k;
const { i: { a } } = u;          // let a = u.i.a;
let { x } = uv;                  // var x: f32 = uv.x;
```

The value on the right is evaluated once. A bare name is read again for each field, since
reading a name costs nothing and names no new local; anything else is bound to an internal local
first, so `const { x, y } = uv * 2.` emits the product once and reads `x` and `y` off it. That
local takes an IR name of its own and no source name, so a program may declare `_d` itself and a
block may hold two such declarations.

An object pattern takes no type annotation, since each name takes the type of the field it
reads. Defaults (`{ x = 1. }`), rest (`{ ...r }`) and computed field names remain refused.

A pattern over `Math`, `const { sqrt, PI: pi } = Math`, binds each name to the member of its key
and lowers to nothing: the name is an alias of the member, not a local that reads a field (§12,
change 0113). It takes no annotation, and a rest element, a default, a computed name and a nested
pattern are refused with the sentence for `Math`: `Math` is a set of members, so it has no
remainder to name and no member absent for a default to stand in for. An assignment pattern,
`({ sqrt } = Math)`, stays refused as any assignment pattern does.

A function-local array pattern reads a homogeneous fixed-length array by index (change 0086).
Omitted positions consume an element; fewer positions than the source length are allowed:

```ts
const [first, , last] = array(1., 2., 3.);
let [copy] = [1., 2.];
const [a, b]: [u32, u32] = [1, 2];
```

A tuple or `array<T, N>` annotation supplies the initializer's type under the existing rules.
Without one, a list in this binding context infers its element type and fixed length exactly
as `array(...)` does: elements must agree, and bare integer literals default to `f32`.
Nested object and array patterns reuse ordinary field access, including getters and access
control. Each bound name keeps its own type, source location, scope and `const` or `let`
mutability. A `let` binding copies its value; changing it does not write the source array.
A component of a `const` binding can be written when its element is written in the pattern's own
list as a call of a vector or matrix type, `const [a, b] = [vec2(1., 2.), v]`: `a.x = 5.` is
taken, as it is on `const a = vec2(1., 2.)` (Rule 6.10), and `b.x = 5.` is `TS8005`.

The source is evaluated once, including with `const [] = makeValues()`. A nested getter used
as another pattern's receiver is also evaluated once, in binding order. No missing value is
manufactured: a pattern longer than its source is refused, including omitted positions past
the end. Array rest, defaults, assignment patterns, parameter patterns and `for...of` patterns
remain unsupported. A vector is read by component, not an array pattern. Runtime-sized,
specialization-sized, empty and mixed-layout arrays remain outside this form.

An existing limit also applies: this version does not copy a whole struct element from a
storage array on the WebGL2 tier. Read its fields with a nested pattern, e.g.
`const [{ x }] = xs`. A struct element of a local or uniform array can be copied into a local
value.

### A default parameter value is filled in at the call site

`function vignette(uv: vec2, strength: f32 = 0.8)` is ordinary TypeScript, and `vignette(uv)` is
how it is then called (roadmap 0.3 item T7,
[#92](https://github.com/typeshade/typeshade/issues/92)). Neither target has default arguments,
so the emitted function keeps every parameter and the missing ones are written where the call
is:

```ts
function vignette(uv: vec2, strength: f32 = 0.8, softness: f32 = 1.35): f32 { ... }
vignette(uv)            // vignette(uv, 0.8, 1.35)
vignette(uv, 0.5)       // vignette(uv, 0.5, 1.35)
```

A call that writes `undefined`, or passes an optional value that is absent, for a parameter with a
default takes the default, as TypeScript does, and the argument is evaluated once.

A default works on a function, a local function (a declaration or a `const` arrow), a method, a static
function and a constructor. It is lowered
once, at the declaration, in the module's scope, so it may read a module const, a binding, a
module variable or an `override`, build a struct, and call another function, including one
declared later or one with a default of its own. An integer default takes its parameter's kind
the way a written argument does, so `b: i32 = 3` emits `3` and not `3.0`.

A default of a local function is lowered in the module's scope too. It cannot read a local of the
enclosing function or another local function yet (not supported yet). The function compiles where every
call passes that argument. A call that omits it is refused once, at the default, with `TS8099`: `The
default for "b" of "f" is "k", and a default of a local function is read in the module's scope, where it
cannot read a local of the enclosing function: not supported yet. Pass the argument at each call that
omits "b".`

The type of that default is still checked, with or without a call that omits it. The compiler lowers the default
inside the local function, where the locals it reads are visible, and a default whose type is not its parameter's is
`TS8003` with the sentence of a module-level function: `The default for "a" is i32, and the parameter is f32.`

A default may not read another parameter of the same function, or `this`. At the call site that
parameter is an expression rather than a value, so `b: f32 = a * 2.` would emit the argument for
`a` a second time and run whatever it calls twice. Compute from the other parameter in the body
instead. Two more shapes have no value to fill from and say so: a default on an entry
parameter, which comes from the pipeline and not from a call, and a default that calls a
function whose own default waits on it.

An optional parameter, `b?: f32`, is filled the same way (change 0093, §76, Rule 7.10): `b` is
`f32 | undefined` in the body, and a call that omits it passes the absent value where the call
is, as a call that writes `undefined` for it does. The arity sentence counts it as a default:
`TS8019 "f" takes 1 to 2 argument(s), got 0.` TypeScript's own grammar holds, in the compiler's
words since no checker runs: `b?: f32 = 0.8` is `TS8020 "b?: T = d" gives "b" two fillers: a
parameter is optional, or has a default, not both (TypeScript's TS1015). Write "b?: T" or "b: T
= d".`, and a required parameter after it is `TS8020 "c" is required and follows the optional
parameter "b": a required parameter cannot follow an optional one (TypeScript's TS1016). Write
"c?: T", or move it before "b".` An entry's and a kernel function's parameters come from no
call, so `x?: T` on one is `TS8020` too: `An entry's parameters come from the pipeline, not from
a call, so "w" cannot be optional. Write "w: T".` and `A kernel function's parameters come from
the host, not from a call, so "k" cannot be optional. Write "k: T".` The old sentence, which
named the default to write instead, is retired.

A call that still omits a parameter without a default reports the range: `"f" takes 2 to 3
argument(s), got 1`. TypeScript allows a default before a required parameter (`f(a = 1., b: f32)`),
where both arguments are required; only the trailing run of defaults fills in, which is
TypeScript's own rule.

One thing the fill changes beyond the call: a default carries its calls into the body that wrote
the call, so `g` whose body is `return f()`, where `f` defaults to `g()`, emits `f(g())` and
calls itself. That is a call cycle, which Rule 8.4 accepts: the compiler lowers it to a loop over an explicit stack.

A call from host code (§64) fills a trailing run of constant defaults in the same way: the generated declaration writes each parameter of that run optional, `export declare function fillRandom(xs: Float32Array, seed?: f32): Promise<void>`, and `fillRandom(xs)` and `fillRandom(xs, undefined)` run with the default (change 0164, Rule 8.21). A default that reads a binding, an `override` or a module variable, or calls a function, is not filled by a host call yet, so its parameter stays required there.

### A local function is a function of the module

`const f = (x: f32): f32 => x * 2.` is how a TypeScript developer writes a helper needed once,
and `const f = function (x: f32): f32 { ... }` is the older spelling of it (roadmap 0.3 item T7,
[#92](https://github.com/typeshade/typeshade/issues/92)). Both were "TS8099 Unsupported
expression", and the call after them "Unknown function".

A local function is a function of the module, named after the body that declares it. It is also a
value an author may hold, return and choose (change 0162): the compiler tags each function of one
signature and lowers a call of a function value to a switch on the tag.

```ts
@fragment
export function fs(): vec4 {
  const f = (x: f32): f32 => x * 2.;      // fn fs_f(x: f32) -> f32
  return vec4(f(3.), 0., 0., 1.);         // fs_f(3.0)
}
```

The name is what lets two bodies each declare an `f`, and the body still writes `f(x)`. A local
function may declare one of its own (`fs_outer_inner`), and one written at the module top level
is a module function already, under its own name; inside a `namespace` it takes the flattened
one, `N_twice`.

Two blocks of one body may each declare an `f` too. A call reads the `f` of its innermost block,
as TypeScript reads it (Rule 8.17), and after the block the name is the outer `f` again. The
second `f` of the body takes the name `fs_f_1`, as a second local variable `i` takes `i_1`.

**A local function reads and writes the variables around it**, as a TypeScript closure does
(Rule 8.17). Neither target has an environment to carry them in, and none is needed: a function
is no value here, so every call of a local function is written where the variables it reads are
in scope. Each variable it reads from a function around it is a parameter the emitted function
takes ahead of its own, and every call passes it. One it writes, or that a local function it
calls writes, is passed by reference, a pointer in WGSL and an `inout` parameter in GLSL ES
3.00 (for a struct or array local, a copy of the function that writes it by its name, §26), so
the write lands in the variable itself and the next call sees it. An array with no size, a
parameter of a kernel function (§65), is never passed by value, since neither target can: the emitted
function reads it in place, through a pointer in WGSL and by its name in GLSL ES 3.00:

```ts
"use typeshade";

export function accumulate(k: f32): f32 {
  let total = 0.;
  const add = (v: f32): void => {     // fn accumulate_add(total: ptr<function, f32>, k: f32, v: f32)
    total += v * k;                   //   (*total) += (v * k);
  };
  add(1.);                            // accumulate_add(&total, k, 1.0);
  add(2.);
  return total;                       // 1.5 for k = 0.5
}

class Meter {
  level: f32 = 0.;
  gain: f32 = 2.;
  feed(xs: array<f32, 3>): f32 {
    // `this` in an arrow function is the method's object; `push` writes it, so `feed` takes it
    // by reference (Rule 8.10) and hands it on: Meter_feed_push(self_, xs[0]).
    const push = (x: f32): void => {
      this.level += x * this.gain;
    };
    push(xs[0]);
    push(xs[1]);
    push(xs[2]);
    return this.level;
  }
}

export function hoisted(x: f32): f32 {
  let steps = 0.;
  bump();                             // a function declaration is hoisted, as TypeScript's is
  bump();
  return steps * x;
  function bump(): void {
    steps += 1.;
  }
}

@fragment
export function fs(): vec4 {
  let m = new Meter();
  return vec4(accumulate(0.5), m.feed(array<f32, 3>(1., 2., 3.)), hoisted(2.), 1.);
}
```

A variable is read when the call runs, not when the function is declared, so a write between
the two is seen. A write through a capture follows the variable's own declaration: a `let` may be
written, a `const` only through the object it built (Rule 6.10), and a whole-rebound value
parameter through its shared mutable local copy (Rule 8.8). A function value keeps to this too:
after `const g = mk(p)`, where `mk` returns `(a: f32) => a + p.k`, a write `p.k = 7.` is seen by
`g(2.)`, and a variable that a counted loop declares is new on each trip (Rule 8.17). A form where
the value and its caller cannot hold one object yet is `TS8099` with its reason (change 0162).
A function named as a fold's callback (`xs.some(near)`, `zip(xs, ys, f)`)
passes what it captures to every call the fold makes. A local function inside a generic function
is made once per instance, `pick_f32_swap`. A generic local function (`function id<T>(x: T): T`) is made
once per set of type arguments its calls use, as a generic function of the file is (Rule 8.9):
`id(a)` and `id(u32(a))` in `f` make `f_id_f32` and `f_id_u32`.

Refused, each with the reason: a call at a point where a variable the function reads is not
declared yet, since TypeScript throws there (`"f" reads "y", which is not declared yet where
"f" is called`); and a function named as a value rather than called (`const g = f`, `return f`),
since nothing at run time can hold a function.

Two shapes of the declaration itself are refused too: a `let`, which would let the name point at
another function, and a type written on the const rather than on the function itself. A return
type it leaves off, its body says, as for any function (below).

### A function that takes a function

A parameter whose type is a function type, written out or through a type alias, takes a function
(Rule 8.18). Where every call names the function it hands over, the function is compiled once
for each function its calls hand it (an optimization, change 0162), as a generic function is once for each set of type arguments. In each copy a call of the
parameter calls the function handed over:

```ts
"use typeshade";

type Op = (a: f32, b: f32) => f32;

function fold3(op: Op, a: f32, b: f32, c: f32): f32 {
  return op(op(a, b), c);
}

function times(body: (i: i32) => void): void {
  for (let i = 0; i < 4; i++) {
    body(i);
  }
}

function mul(a: f32, b: f32): f32 {
  return a * b;
}

export function shade(k: f32): f32 {
  let total = 0.;
  times((i) => {                            // fn shade_body(total: ptr<function, f32>, k: f32, i: i32)
    total += f32(i) * k;                    // times_shade_body(&total, k);
  });
  const xs = array<f32, 3>(1., 2., 3.);
  const big = xs.some((x) => x > k);        // a counted loop over xs (§63)
  return fold3(mul, 2., 3., 4.) +           // fold3_mul(2.0, 3.0, 4.0)
    fold3((a, b) => a + b * k, 1., 2., 3.) + // fold3_shade_op(k, 1.0, 2.0, 3.0)
    total + (big ? 1. : 0.);
}

@fragment
export function fs(): vec4 {
  return vec4(shade(0.5), 0., 0., 1.);
}
```

A call hands a function over by its name, a local one included, or as an arrow function or a
function expression written in the call, or hands over any function value: one held in a
variable, a field or an element, the result of a call, or a choice at run time (`c ? sq : cube`,
change 0162). A function written and called where it is written, `(() => 1.)()`, and a method
read as a value, `o.m`, are function values too. A `const` inside a function that writes a function
type, `const g: (x: f32) => f32 = (x) => x * 2.`, holds one, and its function takes its types from
that type. A function written in the call is a local function of the body
the call is in, so it reads and writes that body's variables as §14's local functions do, and the
copy takes what it captures and passes it on: `total` above is written through a pointer from
`shade_body`, by way of `times_shade_body`. It takes its parameters' types from the parameter's
type, and its return type too, where it writes none; it may leave parameters off at the end, as
TypeScript allows, and so may a function handed over by its name or held in a variable; and when the type returns `void`, an expression body runs as a statement, so
`times(() => n += k)` adds. Inside the function that takes it, a parameter of function type is
called, or handed on to another such parameter (`twice(f)` calling `apply(f, x)` makes
`apply_…` for whatever `f` was).

`zip(xs, ys, f)` takes the same arguments: an arrow function, typed by the arrays, and what its
body returns is what one `zip` is handed returns. So do an array's own methods, `xs.map(f)`,
`xs.forEach(f)`, `xs.some(p)`, `xs.every(p)` and `xs.reduce(f, init)`, each a counted loop the call
runs (§63).

A local function takes a function the same way, and so do a method, a static method, a setter,
a constructor and a field that holds a function (§26): `const twice = (f: (x: f32) => f32, x: f32)
=> f(f(x))` in `run`, handed `(x) => x * k`, is `run_twice_run_f(k, x)`. A copy takes what its
own body captures and what the functions handed over capture, and a variable both reach once:
a local function that writes `total` and is handed an arrow function that writes it too takes
one `total`, by reference.

Refused, each with the reason: a function that does not fit the parameter's type (`"add" takes 2
argument(s), and "(x: f32) => f32" passes 1`); a builtin by its name, or a generic function by its name handed to an
array's method (`xs.map(id)`), where nothing says which instance to take, for both of which an arrow function
that calls it is the fix; a parameter of function type on an entry point, whose parameters the
pipeline supplies; and a function that hands itself a function it builds anew
on every call, whose copies would never end.

### A return type left off is the body's to say

A function that writes no return type returns what its body does, as TypeScript infers it (Rule
8.19): a function of the file or of a namespace, a local function, a generic function's instance,
a method, a getter and a field that holds a function all take the type of their first `return`
with a value, and one with none returns nothing. The `return`s after the first are typed against
it as against a written type, so `return 0` after `return u32(7)` is a `u32`. A call that needs
the type before the body's turn lowers that body first, so a function may be called above its
declaration.

A function, a method, a getter, a local or arrow function bound to a name, or a generic
function's instance, that writes no return type and whose first `return` (or expression body) is a written integer
(`return 1`) or a value no use has decided (`let k = 0; k += 1; return k;`), takes its result
from its calls (Rule 8.19, change 0134). A `return` of a `select` or a `?:` of written numbers
(`return select(0, 1, c)`, §13, change 0189) is a written integer here: `function g() { return 1; }` returns a `u32` where
`vi + g()` is its only call. A call that asks another type takes a copy of the function for that
type, named as a generic instance is (`g_u32`), and the function itself keeps the `f32` result
under its own name. A function the host calls (an export or an `export { … }` clause names it, or
it is a member of an exported class) keeps
the `f32` the host reads even where its calls ask one other type; those calls take the copy. A
generic function's instance has copies of its own. Each copy infers its own locals, and a call in
a copy decides its own callee's copy:

```ts
function g() { let k = 0; k += 1; return k; }
export function a(v: u32): u32 { return v + g(); } // calls g_u32, whose k is a u32
export function b(x: f32): f32 { return x * g(); } // calls g, whose k is an f32
```

Where no call decides (a function only the host calls, a call in a cast, `u32(g())`), the result
is an `f32`, the compiler's choice. The compiler lowers the module at most 16 times, settling one
more link of every chain of such functions each time, so a chain of 16 functions is followed and
one of 17 is not; there, the functions no call decided keep the `f32` of their first `return`,
and the mismatch says which result type to write. A `/` over a call of a function that some call makes an
integer is refused as a `/` over an integer by inference is (§13), whichever copy that call
takes: `f32(vi + g()) + f32(g() / 2) + x * g()` is refused, though the `/` would read the `f32`
copy. The hover shows `function g(): u32` for one type; for copies,
`function g() (u32 or f32 where it is called)` at the declaration (`(method) C.m() (…)`,
`(getter) C.g (…)`, `const f: () => (…)`), the copy's result at each call, and
`let k (u32 or f32 where "g" is called)` at a local the copies type apart. A function that
returns some other value takes the type of its first `return`:

```ts
"use typeshade";

class Rng {
  seed: u32 = u32(1);
  next() {
    this.seed = this.seed * u32(1664525) + u32(1013904223);
    return f32(this.seed >> u32(8)) / 16777216.;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let rng = new Rng();
  const jitter = (k: f32) => (rng.next() - 0.5) * k;
  return vec4(glow(uv) + jitter(0.1), 0., 0., 1.);
}

function glow(p: vec2) {
  return 0.1 / length(p);
}
```

```wgsl
fn Rng_next(self_: ptr<function, Rng>) -> f32 { … }
fn glow(p: vec2<f32>) -> f32 { … }
fn fs_jitter(rng: ptr<function, Rng>, k: f32) -> f32 { … }
```

An arrow function whose body is an expression returns its value, but an assignment, `++`, `--`
or a call of a function that returns nothing runs as a statement and the function returns
nothing: `const inc = () => n += k` adds, where TypeScript would also return the new `n` (Rule
7.2). A method whose every `return` is `return this` returns its object, so a chain goes on from
it (§26). `return g()`, where `g` returns nothing, calls `g` and returns nothing, in any function.

TypeScript types an operator on a vector as `number`, so on its own it would type a function
whose return is `v * 2.` a `number` and underline a caller that reads `.x` off it. The language
service writes the type the compiler infers into the text TypeScript reads, as it does for a
`const` that holds such a product (`docs/language-service-api.md`,
[#162](https://github.com/typeshade/typeshade/issues/162)): `: vec2` after the parameter list of
a function, a method, a getter or an arrow function that writes no return type, handed to a call
or not, so the editor completes `glow(uv).` and reports nothing. Plain `tsc` has no service in
front of it and still types the function `number`; there the return type, written, is the fix. A
return of a call, a constructor or a field keeps its type either way.

Refused, each with the reason: a function whose type waits on itself, which is a call cycle through a function with no written result type, and `TS8031` says it is not supported yet (§4); `return`s of two types (`Function "f" returns f32 at its first "return" and
vec2 at another`); a bare `return` beside one with a value where the result is written as a plain `T` (with no written result the pair is `T | undefined`, §76); a default parameter value that
calls such a function, since every default is lowered before any body; and a setter's value with
no type and no getter, or beside a getter that returns nothing, since nothing says what it takes.
A setter's value that writes no type beside a getter takes what the getter returns, written or
said by its body (§26). An entry point's result is inferred as any function's is (§3, change
0136); it writes its return type when the result carries an attribute other than its stage's
default, or when an object literal it returns matches no single struct (§16).

### Triple-slash directives

`/// <reference path="..." />` and `/// <reference types="..." />` are comments to the parser, so
they always worked, above the `"use typeshade"` directive and below it. They are pinned by a
test now so they keep working.

### An overload signature is skipped, and the implementation is lowered

TypeScript writes a function's overloads as body-less declarations above the one that has a
body (roadmap 0.3 item T6, [#92](https://github.com/typeshade/typeshade/issues/92)):

```ts
export function lum(c: vec3): f32;
export function lum(c: vec3): f32 {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
```

Each signature was "Function "lum" needs a body (no ambient declarations)". They are skipped
now, and one `fn lum` is emitted from the implementation. That is the whole of it, because
TypeScript already checks a call against the implementation signature as well, and this surface
has no `any` for the implementation to widen to: a signature the implementation does not accept
is TypeScript's own error before it reaches here. The same holds inside a `namespace`, under the
flattened name, and on a method, a static function and a constructor, which took this shape
already.

A body-less declaration with no implementation anywhere is not an overload and keeps its error,
which now names the other form: `declare function` declares a function that the host's shader
text supplies (§79).

## 15. Textures, samplers and overrides

Three declarations the surface had no spelling for. None of them is a new IR shape: a
`texture`/`sampler` `ShaderType` and `ModuleDecl.overrides` have been there all along, and the
EDSL builds them with `resource(name, texture2dfT, …)` and `overrideConst(name, type, default)`.

```ts
"use typeshade";

declare const tex: texture_2d<f32>;
declare const atlas: texture_2d_array<f32>;
declare const smp: sampler;
const tint: override<f32> = 0.85;
declare const bias: override<f32>;

interface Color {
  color: vec4;
}

@fragment
export function fs(uv: location<0, vec2>): Color {
  const a = textureSample(tex, smp, uv);
  const b = textureSample(atlas, smp, uv, 1);
  const c = textureSampleLevel(tex, smp, uv, 0.);
  const d = textureLoad(tex, vec2i(0, 0), 0);
  const size = textureDimensions(tex);
  const layers = textureNumLayers(atlas);
  const k = tint + bias + f32(size.x) + f32(layers);
  return { color: (a + b + c + d) * k };
}
```

**A texture and a sampler are written bare**, with no `uniform<>` or `storage<>` wrapper, because a
handle lives in no address space. They take the next binding slot in declaration order like any
other resource, and must be `const`. `texture_2d<T>` and `texture_2d_array<T>` take `f32`, `i32`
or `u32`; the element decides both the WGSL spelling and which reads apply.

**The read a call becomes is decided by the texture, not by the argument count.**
`textureSample(atlas, smp, uv, 1)` on an array texture is the neutral id `textureSampleArray`,
which WGSL spells with the layer as its own argument and GLSL ES 3.00 folds into a `vec3`
coordinate, which is the same choice the EDSL's overloads make. A **layer** is an `i32` and a
`textureLoad` **level** is a `u32`, so `textureLoad(t, c, 0)` emits `textureLoad(t, c, 0u)`
rather than the `0.0` that no backend accepts. That is where a bare number lands, and the
integer-written arms of a conditional or a `select` written directly there land the same way:
`textureSample(atlas, smp, uv, far ? 1 : 0)` takes `i32` arms. A negative literal arm of a layer
gets the refusal of a bare negative layer, "a whole number of 0 or more", and an arm outside the
`u32` of a level or the `i32` of a layer gets the §13 range refusal.
A layer or a level written as a variable may be either integer type (§42).

Sampling is float-only: an integer texture has no filtering, so `textureSample` on one is
refused and names `textureLoad` instead. On GLSL ES 3.00 the texture and the sampler fuse into
one `sampler2D`, and the sampler argument disappears from the call.

**An override is a specialization constant**: the pipeline sets it, so no pass folds it and it
occupies no binding slot. `const q: override<f32> = 0.5` states the default; `declare const q:
override<f32>` has nowhere to put one and takes the type's zero. It must be a scalar
(`f32`, `i32`, `u32`, `bool`) and the default must be a literal of that type, since the declaration
each backend emits carries it, so it has to be known here, and `override<bool> = 1` is refused
rather than emitted as `override q: bool = 1.0;`, which neither compiler accepts. WGSL emits
`override q: f32 = 0.5;`; GLSL ES 3.00 has no equivalent and emits a `#define`.
WebGPU evaluates an operation over overrides when it creates the pipeline, and an integer division
by an override that is 0 fails there. The compiler reads the override from a `let` in such an
operation (`let _c1 = O;` and `(i / _c1)`), so it has the value of the run-time form on every
target (Rules 7.4 and 11.27).

For compute specialization, declare an `override<u32>` and reuse its name in the workgroup
dimensions and the outer length of a workgroup array:

```ts
const WG_SIZE: override<u32> = 64;
let scratch: workgroup<array<f32, WG_SIZE>>;

@compute([WG_SIZE, 1, 1])
export function reduce(lid: builtin<"local_invocation_id">) {
  scratch[lid.x] = 0.;
}
```

The emitted WGSL keeps `WG_SIZE` in both declarations. The host chooses a specialization through
`program.compute(entry, { constants: { WG_SIZE: selectedSize } })` (§69). An override-sized array
is supported only as the outer array in workgroup memory, and WebGPU accepts only positive sizes
within the active device's limits.

**An override may not take the name of a struct field or a resource.** That `#define` is a
preprocessor substitution, so it rewrites every later occurrence of the name, a declaration
included: an override called `uv` beside a `@location(0) uv` varying emitted `#define uv 0.85`
above `in vec2 uv;`, which ANGLE reads as `in vec2 0.85;`. The collision is refused at the
declaration; the WGSL was always fine, which is exactly why nothing caught it.

**A layer and a mip level are whole numbers of 0 or more.** A fractional or negative one is
refused rather than emitted: WGSL rejects it and GLSL ES 3.00 silently rounds, so the two
targets would disagree about the same source. That is the rule the EDSL raises `SD0015` for.

**A compressed texture binds as a float texture** (change 0186). A host makes it with `device.texture()`
and writes its blocks with `texture.write()` (§69). The module declares the same `texture_2d<f32>` as for
any filterable float texture, and names no format. A sample or a load returns the decoded texel, the
colour of an sRGB format in linear space, as for `rgba8unorm-srgb`.

```ts
"use typeshade";

declare const rock: texture_2d<f32>;
declare const smp: sampler;

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  return textureSample(rock, smp, uv);
}
```

```ts
const rock = device.texture({ size: [256, 256], format: 'astc-8x8-unorm' });
rock.write(blocks); // 32 × 32 blocks of 16 bytes
```

**A host fills the layers of a texture, and a shader loads them** (change 0050). A texture that a
shader loads or samples gets its texels from the host with `texture.write(data, { layer, origin, size })`
of `typeshade/runtime` (§69). The call copies bytes into one layer and one region of the texture. A
later call that reads the texture sees them: `textureLoad(atlas, p, layer, 0)` reads the layer the
host wrote, and the two layer numbers count from 0 in the same way. The shader names no new thing, and
the host options are `layer`, `origin` and `size`.

```ts
"use typeshade";

declare const atlas: texture_2d_array<f32>;
declare const out: storage<array<f32>, "read_write">;

@compute([1])
export function probe(): void {
  out[0] = textureLoad(atlas, vec2u(1, 1), 2, 0).x; // the texel that the host wrote
}
```

```ts
const atlas = device.texture({ size: [4, 4, 3], format: 'rgba8unorm' });
atlas.write(bytes, { layer: 2, origin: [1, 1], size: [1, 1] }); // 4 bytes: one texel of layer 2
```

**A function you declare with one of these names keeps winning the call**, as §10 states for
every builtin name: `textureSample`, `textureSampleLevel`, `textureLoad`, `textureDimensions`
and `textureNumLayers` declared in the file are the author's functions. Each writer emits one
under a name its target does not predeclare, `textureSample_`, and every call of it with that
name, so a sampling call the compiler writes for itself still reaches the builtin.

**A host declares the format of a sampled texture and the state of a sampler** (change 0181). A
sampled texture's type holds no format and a sampler's holds no state, since any compatible
choice gives the same program. A host with no TypeShade builds both from the JSON alone, so the
build script that calls `compile()` passes them beside the shader:

```ts
const result = compile(source, {
  fileName: 'repro.shade.ts',
  resources: {
    distances: { format: 'rgba8unorm' },
    bits: { format: 'r32uint' },
    smooth: { magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge' },
  },
});
reflect(result.module); // distances: textureFormat 'rgba8unorm'; smooth: samplerState { ... }
```

The keys are binding names. A texture takes `format`, a `GPUTextureFormat` string. A sampler
takes the members of `GPUSamplerDescriptor`: `magFilter`, `minFilter`, `mipmapFilter`,
`addressModeU`, `addressModeV`, `addressModeW`, `lodMinClamp`, `lodMaxClamp`, `maxAnisotropy`
and, on a `sampler_comparison`, `compare`. `reflect()` reports a texture's `textureFormat` and a
sampler's `samplerState`, every member present with WebGPU's default filled in (`compare` only on
a comparison sampler), so a consumer passes the state to `createSampler` unchanged. A binding with
no declaration carries neither field, and the emitted WGSL and GLSL do not change. A WebGL2 host
reads the format from the texture row and the state from the sampler row, and joins them through
`samplerPairs`. The RHI of the WebGL2 tier maps `mipmapFilter`, `lodMinClamp` and `lodMaxClamp` (change 0177,
milestone 1), and `device.sampler()` takes them (milestone 2). The runtime has no WebGL2 mapping
yet for `maxAnisotropy`, though WebGL2 itself has `EXT_texture_filter_anisotropic` (OD-11).

`compile()` refuses a declaration that does not fit its program, with `TS8022` or `TS8003`, and
returns no `wgsl`: a name that is no binding; `format` on a sampler, sampler state on a texture,
or any entry for a buffer or a storage texture; a format that is no `GPUTextureFormat`, or that
needs an optional device feature; a format that does not fit the texture's element or its
`sampleType`; an unfilterable format (`r32float`, `rg32float`, `rgba32float`) on a texture that a
bind group layout takes as `'float'`, whatever its sampler is; a depth format on a `texture_2d<f32>`;
a depth or stencil format on a `1d` or `3d` texture; a format that cannot be multisampled
(`rgba8snorm`, `rgba32float`, `r32uint`) on a `texture_multisampled_2d`; `compare` on
a plain sampler, or none on a `sampler_comparison`; and a state WebGPU refuses (`maxAnisotropy`
above 1 with a filter that is not `'linear'`, a negative `lodMinClamp`, a `lodMaxClamp` below
`lodMinClamp`, a value of a member that it does not take). The editor reads the `.shade.ts`
alone, so it shows no format. The Vite host import and the EDSL `module()` take no `resources`
yet.

The multisampled texture is §37 and the storage texture §33.

## 16. Object literals take the declared struct

A class value derived from a declared base may also occupy that base position when the compiler
proves its base view read-only and dispatch-equivalent (§26). The same conversion applies to
contextual fields and array elements, with the source value evaluated once.

Which struct `{ … }` builds comes from the type the position **declares**: a function's
return type, a `let`/`const` annotation, or a parameter type.

```ts
"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}

interface FsIn {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}

export function shade(o: FsIn): f32 {
  return o.uv.x;
}

@vertex
export function vs(i: builtin<"vertex_index">): VsOut {
  const p = vec2(0., 0.);
  return { pos: vec4(p, 0., 1.), uv: p }; // the return type says VsOut
}

export function pick(): f32 {
  const a: FsIn = { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) }; // the annotation says FsIn
  return shade(a) + shade({ pos: a.pos, uv: a.uv }); // the parameter says FsIn
}
```

**An entry that writes no return type** (Rule 8.19, change 0136) takes the one struct whose
fields are the literal's names, among every struct the program declares except a struct a
binding (`uniform<T>`, `storage<T>`), a module variable or workgroup memory holds. A struct the
program names nowhere else is found too, so `return { color: … }` from a fragment entry builds
the `Color` the file declares beside it, and a resource struct such as `Frame` in
`examples/gallery/loops-over-data/loops-over-data.shade.ts` is never an entry's result by inference. A literal that
matches no struct or several keeps `TS8022`, and its sentence names the remedy:
`Object literal { a, b } matches "P" and "Q" alike, so the entry's result is not known: write the return type.`
This wider table is for that one position. Every other position keeps the table of the structs
the program uses, so a used `P { a, b }` beside an unused twin `Q { a, b }` still builds a `P` in
a helper's literal.

Matching the field **names** against the struct table is the fallback, for a position that
declares nothing (`const o = { … }` with no annotation). It stays because it is often enough,
but it could never answer the case above: `VsOut` and `FsIn` have the same fields, so the name
set does not distinguish them and the literal was rejected inside a function that states
exactly which one it returns.

A declared struct also improves the diagnostics, because there is something to name:

| | before | after |
| --- | --- | --- |
| `return { a: 1. }` for a two-field `P` | `Object literal { a } does not match a known struct.` | `Missing field "b" for struct P.` |
| `return { a: 1., c: 2. }` | `Object literal { a, c } does not match a known struct.` | `Struct P has no field "c".` |

The context reaches **inward**: the struct is resolved before the field values are lowered, so
a nested literal is built against the type of the field it fills. `{ i: { x: 1. } }` for an
`Outer { i: Inner }` picks `Inner` even where a same-shaped `InnerTwin` exists.

**Three more positions declare a type without an annotation of their own**, and each one
takes it:

| | where the type comes from |
| --- | --- |
| `o = { a: 3., b: 4. }` | the target's own declaration, carried to the assignment |
| `c ? { … } : { … }` | the ternary's position, passed to both arms |
| `array<Q, 2>({ … }, { … })` | the constructor's type argument |

What is left to name matching is a position that declares nothing at all: a literal as an
operand, an index, or the base of a property access. A twin is unresolvable there, as before.

A contextual type that is not a struct is ignored here rather than reported, because
`const o: f32 = { a: 1. }` is a mistake about the declaration. That does not always mean the
declaration is what names it: the literal is lowered first, so with twins in scope the
fallback fails before the declaration's check runs and you get
`Object literal { a, b } does not match a known struct.` plus `Unknown identifier "o".`
instead. The position still owns the mistake; it does not always get to be the one that
reports it.

A **repeated** field keeps taking the last value, in every position, as it always has:
`{ a: 1., a: 2., b: 3. }` builds `P(2., 3.)`. TypeScript's own `TS1117` reports it in the
editor, so the compiler does not repeat the complaint.


### `...` spreads a struct's fields

`{ ...p, y: 9. }` is the fields of `p` with `y` written over one of them, so it lowers to one
read per field of `p`'s struct (roadmap 0.3 item T7,
[#92](https://github.com/typeshade/typeshade/issues/92)):

```ts
const q: P = { ...p, y: 9. };     // P(p.x, 9.0)
const q: P = { y: 9., ...p };     // P(p.x, p.y)
const q: Inner = { ...o.i, b: 9. }; // Inner(o.i.a, 9.0)
```

`{ ...p }` of a struct that has no object field is a copy: a new object that no other name holds
(change 0142, §70). A struct with an object field shares that field with the original, as in
JavaScript. That is a store of `p`, so it follows rule 2 of §70: it is accepted where `p` is a
local that the function does not use after the statement, and it is `TS8099` otherwise (stage 3),
unless the program never writes an object of that type (rule 6 of §70).

Later wins, over a written field and over an earlier spread, which is TypeScript's own rule and
already how a repeated field was taken. A spread may fill part of a bigger struct with the rest
written, and the target struct is decided by an annotation or, with none, by the field names the
literal ends up with.

Three shapes have no form here. A vector's components are read by name,
so `{ ...v }` is refused. A fieldless class spreads no fields and can initialize its annotated
class value with `{}`. A value that is not a plain read: the spread reads its operand once
per field, so a call would run once per field with it; bind it to a const first. And a field the
target struct has not got, which names the field rather than saying the literal does not match.

Every other spread has no form here. `f(...args)` needs an argument count known only at run
time. `[...xs]` spreads a list into a list, which a shader array does not do, and the refusal
names the elements to write in its place, `xs[0], xs[1]`, or `xs.slice()` for a copy of the whole array (§18, §63).

## 17. What a `for` loop may say, and what it is told

A `for` means what it means in TypeScript (Rule 7.5, change 0136): the initializer runs once,
the condition (`true` when there is none) is tested before each trip, and the update runs after
each trip and at each `continue`. The compiler records whether a `for` is **counted**: an integer
induction variable, a constant step, and an exit that compares the variable to a bound the body
does not write. A counted loop carries that fact into the IR, where the proof of a kernel
function's loop reads it (§65). Any other `for` is an **open loop**, as a `while` is. The start
and the bound of a counted loop may be runtime values, and a trip count has no ceiling: #203
removed the 256-trip limit and the constant bound, and made `while` an open loop. The first part
of this section says what that means; the rest is the counted loop's older detail, which still
holds.

**Every `for` TypeScript accepts compiles, except one that never ends.** Each header below was
refused before change 0136, most of them with a sentence that said to write the loop as a
`while`. Each is an open loop now, and both targets accept it (measured on Tint and on ANGLE):

```ts
"use typeshade";

export function isqrt(x: f32): f32 {
  const a = max(x, 0.);
  let r = max(a, 1.);
  for (;;) {
    const next = 0.5 * (r + a / r);
    if (abs(next - r) < 0.0001) {
      break;
    }
    r = next;
  }
  return r;
}

export function ramp(): f32 {
  let s = 0.;
  for (let x = 0.; x < 1.; x += 0.25) {
    s += x; // x is an f32: its initializer is
  }
  for (let i = 0, j = 10; i < j; i++, j--) {
    s += f32(j - i);
  }
  return s;
}
```

| Header | Before change 0136 |
| --- | --- |
| `for (;;) { …; if (c) { break; } }` | `TS8007 for is missing an exit condition.` |
| `for (let x = 0.; x < 1.; x += 0.25)` | `TS8003 cannot compare i32 and f32` (the counter was made an `i32`) |
| `for (let x: f32 = 0.; x < 1.; x += 0.25)` | `TS8008 for induction must be i32 or u32, got f32.` |
| `for (let i = 0, j = 10; i < j; i++, j--)` | `TS8008 for-init must declare exactly one identifier.` |
| `for (k = 2; k < 6; k++)`, `for (; k < 6; k++)` | ``TS8008 for-init must be `let i: i32 = <start>` …`` |
| `for (let i = 0; i < 6;) { i += 2; }` | `TS8008 for-update is required (e.g. i++).` |
| `for (let i = 0; i < n; i++) { n -= 1; }` | `TS8006 for bound reads "n", which the loop body writes, …` |
| `for (let i = 0; !done; i++)`, `i < n && acc < 3.` | `TS8006 for exit must compare "i" to a bound …`, `… joins the bound …` |
| `for (let i = 0; i != n; i++)`, `n` a uniform | `TS8006 … with a runtime bound exits only if "i += 1" lands on it exactly.` |
| `for (let i = 1; i < 100; i = i * 3 + 1)`, `i >>= 1`, `v.x += 1.` | `TS8008 for-update must be i++ / i += <const>, or i *= / /= <const>.` |

A name the header declares with no type and a value written as an integer is still an `i32`,
or a `u32` against a `u32` bound, so `for (let i = 0; i < 10; i++)` counts in `i32` as it always
did. A name declared with any other value takes that value's type, as a `let` does:
`for (let x = 0.; …)` counts in `f32`. A start `i32(…)`, `u32(…)`, `f32(…)` or `f64(…)`, or an `as` that
states its type, gives the counter that type: `for (let j = f32(3); j < 8; j++)` counts
in `f32`, and `j / 2` is `1.5` on the first trip. An `f32` counter is no index (`xs[i32(j)]` converts it), it is compared with an `f32`, and a
kernel function's loop over one is not counted, so it runs on the CPU with `TS8070` (§65). The IR `for` holds one initializer and one update, as
WGSL's header does, so a header with two declarations or a comma update runs its declarations
ahead of the loop and its updates at the end of the body and at each `continue`:

```wgsl
var i: i32 = 0;
var j: i32 = 10;
for (var _w: i32 = 0; (i < j); _w = (_w + 1)) {
  s += f32((j - i));
  i = (i + 1);
  j = (j - 1);
}
```

What stays refused is the loop the compiler proves never ends, by the rule a `while` has: a `for`
with no condition, or one that folds to `true`, and no `break` or `return` that leaves it, is
`TS8007 for (;;) has no break or return in its body, so it never ends. Leave it with a break, or write the exit into the condition.`;
a constant header whose step never moves the counter, never reaches its bound or leaves its type
first keeps its sentence below. An `f32` counter can also stop where its step rounds away: at 2^24, `j + 1`
is `j` in `f32`. The compiler walks an `f32` header in `f32` when its start, bound and step are constants
and its condition is one comparison of the counter. A counter that stops, or swings between two
values, before the condition fails is refused, unless the body has a `break` or a `return` or
writes the counter (a `discard` does not leave a loop, as in `for (;;)`):
`TS8007 for (j = 16777216; j < 16777220; j += 1) does not exit: "j += 1" leaves "j" at 16777216 in f32.`
A header whose start, bound and step are whole numbers as written, and whose step does not divide, is refused
too when `f32` runs it another number of times than the numbers say. `f32` does not hold every whole number
past 2^24, and it rounds a fraction on the way to one:
`TS8007 for (j = 16777200; j < 16777217; j += 1) runs 16 times in f32 and 17 times as written: the bound is 16777216 in f32, not 16777217. Count in an integer: start the counter with i32(...) or u32(...).`
A step of a decimal fraction is not counted this way: `for (let j = 0.; j < 1.; j += 0.1)` runs 10 times in
`f32` and 11 times in TypeScript (Rule 1.3).
An `f64` header is walked in the same way, as doubles, and its sentence ends in `in f64.` For the
`f32` loop above, a step of 2 (`j += 2`) or an integer counter ends. Appendix B of the language design lists
the headers that are not walked. A `++` used as a value stays `TS8099 ++/-- is a statement, not a
value.` (`for (let i = 0; i++ < 5;)`), and an update that is no statement is refused as the same
statement in a body is.

What this costs, recorded in change 0136: a `for` no longer promises a reader that it is
counted, and a mistake in a counted header passes as an open loop: `for (let i = 0; i < n; j++)`
compiles, and never ends when `n > 0`. A kernel function's loop that is not counted runs on the
CPU with the `TS8070` warning (§65).

**A bound may be a value the program learns at run time.** A count from a uniform, an array's
length, a parameter, an `override`: any integer expression the body does not write.

```ts
"use typeshade";

declare const verts: storage<array<vec3f>>;
declare const hits: storage<array<u32>, "read_write">;

@compute([64])
export function main(gid: builtin<"global_invocation_id">): void {
  let count: u32 = 0;
  for (let t = 0; t < verts.length / 3; t++) {
    if (verts[t * 3].y > f32(gid.x)) {
      count += 1;
    }
  }
  hits[gid.x] = count;
}
```

The counter needs no annotation. `verts.length` is a `u32`, and an unannotated counter whose
start is a non-negative integer literal takes the type of a `u32` bound, so `t` is a `u32` here.
Otherwise an integer-written counter is an `i32`, as it always was: with an `i32` annotation, a
negative or computed start (`3 + 1`), or an `i32` bound. Before this, the
loop above was `TS8003 cannot compare i32 and u32`, about a type the author never wrote.

**A counter with no written type is read as a float where a float is wanted** (Rule 7.5, change
0207). The counter keeps its integer type, and its hover shows it. Where a float is wanted, the
compiler reads `i` as `f32(i)`, so the author writes no cast:

```ts
"use typeshade";

declare const weights: storage<array<f32>>;

export function weighted(p: vec2f): f32 {
  let s = 0.;
  for (let i = 0; i < weights.length; i++) {
    s += weights[i] * i; // weights[i] * f32(i)
  }
  for (let x = -1; x <= 1; x++) {
    s = min(s, length(vec2f(x, 0.) - p)); // vec2f(f32(x), 0.)
    s += (x - 2) * 0.5; // (f32(x) - 2.) * 0.5
  }
  return s;
}
```

A float is wanted beside a float scalar, vector or matrix in an arithmetic operator, beside a
float scalar in a comparison, in an argument of a float parameter or builtin, in an element of a
float vector or matrix constructor, and in an assignment, a typed declaration, a field or a
`return` whose place is a float. The loop need not be counted, and a header may declare several
such names. A start that reads a typed name, or a builtin whose result has one type, has a stated
type: the counters of `let i = n` with `n: i32` and of `let i = textureDimensions(t).x` take the
written cast.

`+`, `-`, `*` and unary `-` over counters and integers written with no type convert each counter,
not the result: `(i - 2) * 0.5` starts at `-1` for a `u32` counter too, where `f32(i - 2)` wraps.
Past 2^24 an `f32` no longer holds each integer, so write the cast of the whole expression where
the integer result matters. Beside a double (`d * i`) and in an `f64` place (`const d: f64 = i`)
the counter is read as `f64(i)`, which holds the exact value of every counter (§39). So is each
counter in an expression of written numbers there: `d + i * 0.1` is `d + f64(i) * 0.1`.

An integer place takes the integer: an index, a bit operator, `i / 2` where an integer is wanted,
and a call whose parameter is `f32 | i32` or that has an overload on `i32`. These stay refused
where a float is wanted:

| Form                                                 | What to write                                           |
| ---------------------------------------------------- | ------------------------------------------------------- |
| `let i: i32 = 0` or `let i = i32(0)`, then `i * 0.5` | `f32(i) * 0.5`: the author stated the type              |
| `s += i / 2`                                         | `f32(i) / 2` for the float division, which the text says |
| `const k = i - 2; k * 0.5`                           | `f32(k) * 0.5`: `k` has a type of its own               |
| `(i % 2) * 0.5`, `(i & 1) * 0.5`, `abs(i - 2) * 0.5` | `f32(i % 2) * 0.5`: the value is an integer result      |
| `(c ? i : 0) * 0.5`, `select(0, i, c) * 0.5`         | `f32(c ? i : 0) * 0.5`                                  |
| `i < p.x` in the header                              | `f32(i) < p.x`                                          |
| `[i, 1.5]`, `array<f32, 2>(i, 1.)`                   | `[f32(i), 1.5]`, `array<f32, 2>(f32(i), 1.)`            |
| `g(i)` with `g(x: f32 \| vec2f)` or such overloads   | `g(f32(i))`: only a parameter that is a float takes it  |
| `o ?? i` with `o: f32 \| undefined`                  | `o ?? f32(i)`                                           |

All but the first two rows have one meaning and are not supported yet.

The start may be a runtime value too, which is how a kernel strides over data:
`for (let i: u32 = lid; i < params.count; i += 64)`. Both targets accept the loop as written;
#203 measured `for (…; i < data.length; …)` (the emitted `arrayLength(&data)`) and a uniform-bounded `for` and `while` on
Tint and on ANGLE.

The step is still a constant, so the compiler still knows which way the counter moves. A
header whose step moves the counter away from a runtime bound (`i < n; i -= 1`), a factor from a
start of 0 (`i < n; i *= 2`), `!==` against a runtime bound, and a factor that is not a whole
number of 2 or more are not counted, so each is an open loop (change 0136); each was refused,
and none of them is proved never to end, since the bound is known only when the loop runs.

**The update of a counted loop is one of the counted forms.** `i++`, `i--`, `i += c`, `i -= c`,
`i *= c` and `i /= c` step the counter, and so do `i = i + c`, `i = c + i` and `i = i - c`,
which are `i += c` and `i -= c` spelled out (Rule 7.5). The sum is typed as the same assignment
in the body is (Rule 7.1): `i = i + 2.` and `i = i + u32(1)` on an `i32` counter are
`TS8003 Type mismatch: cannot + i32 and f32 …` and `… cannot + i32 and u32 …` in the header as
there. Any other update (`i <<= 1`, `i %= 3`, `i = i * 2`, `i++, j++`, `v.x += 1.`,
`xs[0] += 1`) is the update of an open loop, lowered as the statement it is; each was
`TS8008 for-update must be i++ / i += <const>, or i *= / /= <const>.` until change 0136. An
update to a name nothing declares (`zz += 1`) is `TS8022 Cannot assign to unknown name "zz".`, as
`zz++` is. A `for` the compiler does not lower always leaves an error, and one that no other
refusal explains is `TS8099` with that reason.

**An exit with another test is an open loop.** `for (let i: i32 = 0; i < 8 && i !== 3; i++)`
joins the bound with a second test. It was `TS8006 for exit joins the bound "i < 8" with "i !== 3",
and a counted loop's exit is its bound alone. …, or write the loop as a while.` It is an open
loop now, and runs the trips the `while` with the same condition runs. The bound may stand on
either side of the `&&`, and an unannotated counter takes its type from it, so
`i < data.length && data[i] > 0.` counts in `u32`.

What is not checked, because the value is not known before the loop runs: that the counter
reaches a runtime bound before it leaves its type. `i <= n` with `n` at the type's maximum never
fails, and `i += 4` wraps past a bound within 4 of it. All three engines run such a loop the same
way; Appendix B of the language design records it.

**No trip count is too many.** `for (let i: i32 = 0; i < 100000; i++)` compiles; it was
`for trip count 100000 exceeds 256.` Neither target limits a trip count, and nothing downstream
read the ceiling but the check itself, which is why #203 removed it. A constant header is still
counted exactly, and a count that leaves its type or never ends is still refused, as below.

**A `while` is an open loop.** It ends when its condition fails, or at a `break` or a `return`,
and its condition may be anything of type `bool`: `while (sp > 0)` over a stack, which is how a
BVH is traversed, or `while (true)` with a `break` once an iteration has converged. The one
`while` refused is the one that certainly never ends, a constant `true` with nothing in its body
that leaves it:
`TS8007 while (true) has no break or return in its body, so it never ends.` A constant that
holds `true` is the same loop: `const ON = true;` then `while (ON) { … }` is
`TS8007 while (ON) has no break or return in its body, so it never ends.`, and so is a namespace's
constant or a static readonly (`while (C.ON)`), and `!`, `&&`, `||` or a comparison over constants
(`while (!PAUSED)`, `while (N > 0)`). Each used to compile, and never end. A comparison of
floats is read this way only over literals and module constants that f32 holds exactly, with no
arithmetic between (`while (H > 0.)` for `const H = 0.5`), because the targets compute it in
f32: `const A = 0.1; const B = 0.2;` then `while (A + B > 0.3)` is false there, and the loop runs
no trip, where doubles make it true. A `?:`, a call, a float comparison over arithmetic or a
local, or a local `const` holding one of those (`const go = !OFF`) is still read as a runtime
condition (Appendix B of the language design). A `break` inside a nested loop or a `switch`
leaves that statement, not this loop, and is not counted as a way out.
A `for` with no condition is this loop too: `for (;;)` with a `break` compiles, and emits the
same text as `while (true)` (change 0136).

A condition that is not a `bool` is refused as it is in an `if` or a `for`. TypeScript reads any
value there by its truthiness, and `while (k)` on an `f32` compiled with no word, then failed in
Tint (`for-loop condition must be bool, got f32`). Now it is
`TS8003 while condition must be bool, got f32. Compare it with zero: while (k !== 0.).`, and a
vector of bools is told `Reduce it: while (any(b)) or while (all(b)).` A struct, an array, a
vector of numbers or a constant (`while (E.A)`) is told its type alone.

The compiler does not check that a `while` body moves toward its exit. An open loop is the
author's to end, as it is in WGSL, and one that spins on a GPU is ended by the device's watchdog,
which loses the device. `examples/gallery/loops-over-data/loops-over-data.shade.ts` holds all three loops, a
uniform-bounded `for`, a stack walk and a converging `while (true)`, and the compile gate runs it
on Tint and on WebGL2.

**`for (const x of xs)` iterates an array.** It is the other loop a TypeScript author writes
over data, and it was `TS8013 for-of / for-in iterate JS objects`. Over an `array<T, N>` or a
runtime-sized storage array it is a counted loop over the indices: the trip count is the array's
length, which the body cannot change, so there is nothing left to check.

```ts
"use typeshade";

class Light {
  pos: vec3;
  power: f32;
}
class Scene {
  lights: array<Light, 4>;
}
declare const scene: uniform<Scene>;

export function lit(p: vec3): f32 {
  let s = 0.;
  for (const l of scene.lights) {
    s += l.power / (1. + distance(p, l.pos));
  }
  return s;
}
```

It lowers to a counted loop, `for (var _i: u32 = 0u; _i < 4u; _i = _i + 1u) { … }`, with
`arrayLength(&xs)`, which `xs.length` lowers to, as the bound of a runtime-sized array. Over
numbers or vectors, the element is read at the top of each trip, `let x = xs[_i];`, as
TypeScript's array iterator reads it, and `for (let x of xs)` gives a copy the body may change
without writing the array. Over an array of objects, `for (const p of ps)` names each element:
no copy is taken, each use of `p` is `ps[_i]`, and a write through `p` or through `ps` is one
write to the element (§70, change 0142). `break` and `continue` do what they do in any loop.
The counter `_i`, like the `_w` a `while` counts with, is a name of the compiler's own, and the
source cannot reach it (Rule 2.2): an `_i` the body reads is the author's, and a counter whose
name a local, a module constant, a binding, a function or a struct already has takes the next free
one, `_i_1` or `_w_1`. An author's `_i` read in the body used to read the counter, silently; an
author's `_w` beside a `while`, or a second `while` in the function, failed in the backend; and a
call in the body to an author's `function _w` reached the counter, which Tint refused.

Three shapes are refused. A vector is not an array (`TS8003`): index it, or write it into an
`array<T, N>`. The array has to be a name, or a member or index path to one (`TS8006`), because
it is read on every trip: `const xs = make(); for (const x of xs)`. And `for…in` stays `TS8013`,
since a shader value has no keys to enumerate. In the editor the ambient `array` and list types
are iterable, so the loop type-checks there too.

**Before #203**, three things about the counted loop changed, and they still hold.

**The step may scale, not only add.** The four update forms are `+=`, `-=`, `*=` and `/=`:

```ts
"use typeshade";

export function shrink(): f32 {
  let a = 0.;
  for (let i: i32 = 64; i > 1; i /= 2) {
    a += 1.; // 64 32 16 8 4 2, six trips
  }
  for (let j: i32 = 1; j < 64; j *= 2) {
    a += 1.;
  }
  for (let k: i32 = 8; k > 0; k -= 2) {
    a += 1.;
  }
  return a;
}
```

A halving loop over a mip chain or a doubling one over a binary reduction is an ordinary
counted loop: it reaches its bound in six iterations, and the only reason it was
`Unsupported for-update.` is that nothing read it. `%=` is arithmetic too and stays out, not
for want of a lowering: a remainder step is a fixed point after one application, whatever the
start, so no `for` it heads would exit.

**A loop that exits too late is told that, not that it does not exit.** The trip count is
computed rather than walked, so the answer is exact at any size:

| | before | after |
| --- | --- | --- |
| `for (let i: i32 = 0; i < 1024; i++)` | `for (i = 0; i < 1024; step 1) does not exit.` | `for trip count 1024 exceeds 256.`, and since #203 no error |
| `for (let i: i32 = 0; i < 16; i--)` | `for (i = 0; i < 16; step -1) does not exit.` | `for (i = 0; i < 16; i -= 1) does not exit.` |

The old counter walked the sequence and could only look 258 steps ahead, so a policy violation
(the ceiling #203 later removed) and a non-terminating loop shared one message. They are different mistakes and the fix for each
is different: the first wants a smaller bound, the second a step that moves toward it. The
second row is the loop that really does not exit, so it keeps its sentence; what changes there
is only how the step is spelled back, since `i--` and `i -= 1` reach the counter as one step.

**A loop that runs out of its type is a third answer**, and it used to wear the second one.
`for (let i: i32 = 1; i < 2147483647; i *= 3)` does reach its bound, but only once `i` has
passed what an `i32` holds, so what the hardware does on the way is an overflow and not an
exit. It says `walks "i" outside the range of i32 before the condition fails.` and carries
`TS8006` rather than `TS8007`, because that is a statement about the bound and not about
termination.

A step that cannot advance the variable says which way it fails: `i += 0`, `i *= 1`, `i *= 0`
and `i /= 0` each get their own reason instead of one sentence about a step of 0. `i /= 0` is
stuck rather than unpredictable, and the message says so: WGSL defines integer `x / 0` as `x`.

A step the induction type cannot **hold** is refused at the source rather than retyped:
`i *= 2.5` on an `i32` counter reads `does not fit "i", which is i32: 2.5 is not a whole
number.`, and `i += 3000000000` reads `is outside its range.` Both used to become a literal of
the counter's type that only the backend could refuse, naming a number the source does not
contain. A step **written** as a float but valued as a whole number (`i += 2.0`) is still
accepted, exactly as §13 accepts `let y: i32 = 0.`

**What this does not cover.** The multiplicative step has no `fn()` EDSL spelling, so `ir-equality.test.ts` has
no twin to pin `i *= 2` against; the CPU trip count in `loop-shapes.test.ts` stands in for that
until `forRange` takes a step operation.

## 18. A list as an array's initializer

An `array<T, N>` takes a list where its type is written, in a function body and at module
scope:

```ts
"use typeshade";

export function ramp(i: i32): f32 {
  const stops: array<f32, 3> = [0., 0.5, 1.];
  const weights: array<i32, 3> = [1, 2, 1];
  let scratch: array<f32, 2> = [0., 0.];
  scratch[0] = stops[i] * f32(weights[i]);
  return scratch[0];
}
```

It is the same declaration `array<f32, 3>(0., 0.5, 1.)` makes: the same `construct` node and the
same emitted text, so the two spellings are one program, and `src/compiler/ts/ir-equality.test.ts`
pins both against the EDSL's `construct(arrayT(f32T, 3), …)`.

A list with no annotation takes its element type and its length from its elements (change
0114, S2), in a function body and at module scope, for a `const` and a `let`:

```ts
const stops = [0., 0.5, 1.];          // array<f32, 3>
const corners = [vec2(0.), vec2(1.)]; // array<vec2, 2>
const LUT = [0.25, 0.5] as const;     // module scope: array<f32, 2>, read-only
```

It is the declaration the annotated list makes, and the editor's hover shows the sized type,
`const stops: array<f32, 3>`. `as const` on a module-scope list gives the same sized array; a
module constant is read-only, so a write to `LUT[0]` is `Cannot assign to "LUT" — it is a module
const.` in both halves. A function-local `as const` list is not taken yet. The elements must share
one type, and a list that does not says which types it found, one sentence on the declaration:

- `[1., true]`: `"const a" takes its type from its list, whose elements must share one type:
  element 0 is f32 and element 1 is bool.`
- `[1, 2.5]`, an integer-written number beside a float (change 0114, decision D2, until #148
  settles the integer default): `… element 0 is an integer-written number and element 1 is f32.
  Declare the type: const a: array<f32, 2> = [...].`
- `[]`: `"const a" takes its type and its length from its list, and an empty list has neither: a
  shader array has at least one element. Write its elements.`
- A list of integer-written numbers alone, `[1, 2, 3]`, takes its element type from its uses
  (change 0114, Amendment A3, stage S2c; Rule 5.1), as a `let` of an integer-written number does
  (§13), for a `const` and a `let`, in a function body and at module scope. An element read
  (`a[i] + vi`, `xs[a[i]]`), an argument of a declared `array<T, N>` parameter, an assignment to
  a typed array, a `return` in a function whose result type is declared and the variable of
  `for (const x of a)` decide it. Where no use decides, it is `array<f32, 3>`. The hover shows the
  decided type, `const a: array<u32, 3>` where an index and a `u32` use meet. Uses that need
  `i32` and `u32` are refused as for a `let`: `Cannot infer "a": its uses require i32 and u32.
  Write an explicit type annotation on "a" and cast the uses that need another type.` A `/` over
  an element that its uses make an integer is refused as the `/` over a `let` is: `"a" is a u32
  where another line reads it, and no operand of "a[0] / 2" has a declared type, so the "/" does
  not say which division it is. Write "u32(a[0]) / 2" for the integer division.`
- An element that is a `select` or a `?:` of written numbers (`[select(0, 1, c), 2]`, §13, change
  0189) is an integer-written number in this list: the elements take their type from the uses as
  `[0, 2]` does. Beside a float element it is refused as `[1, 2.5]` is. A list at module scope
  that holds one stays refused (§24).

A constructor with a constant length gives the size too, with no list: `new Array(16).fill(0.)`,
`new Float32Array(4)` and `Array.from({ length: 8 }, (_, i) => f32(i))` (§63, change 0114, S2).

Elsewhere a list carries no type of its own, which is what decides where it is allowed and what
it means:

- It is an initializer, as above or where the declaration states an `array<T, N>`, the source of
  an array binding pattern (§14), or a value in a position that declares an array type (§28).
  That binding context can infer a homogeneous fixed-length array: `const [a, b] = [1., 2.]`.
  `[1., 2.].reduce((a, b) => a + b)` is refused, naming the spelling that works.
- The size must be fixed and must match: `array<f32>` has nothing to fill, and
  `array<f32, 3> = [1., 2.]` is an arity error.
- Every element must be the element type. There is no implicit conversion, so
  `array<f32, 2> = [1., i32(2)]` is refused rather than silently widened.
- A number **written** in the list takes the element type by the same rule §13 gives a scalar
  declaration, so `array<i32, 3> = [1, 2, 3]` emits `array<i32, 3>(1, 2, 3)` and
  `array<i32, 2> = [1., 2.]` is accepted the way `const x: i32 = 1.` is. What that rule
  refuses, the element check reports: `array<i32, 2> = [1.5, 2]`, `array<u32, 2> = [-1, 2]`
  and `array<i32, 2> = [3000000000, 2]` each name the element and its type. A value that
  states its own type, `i32(2)`, keeps it.
- An **array of arrays** is not supported yet, list or call (Rule 1.2). The GLSL backend has no
  lowering for it on the WebGL2 tier. The compiler refuses it on every tier, so that the two
  targets agree about the same source. Measured through the compile gate,
  `array<array<f32, 2>, 2>` passes Tint. The WebGL2 context fails it with *arrays of arrays
  supported in GLSL ES 3.10 and above only*. That is an API fact, and the lowering is
  TypeShade's work (OD-11). Flatten it: one `array<f32, 4>` indexed by `row * width + column`.
- A spread and a hole are refused. A spread is one sentence that names the elements to write in
  its place: `[...xs, 3.]` with an `array<f32, 2>` `xs` is `"...xs" spreads a list into a list,
  which a shader array does not do: write its elements, xs[0], xs[1].` A list that is the spread
  alone, `[...xs]`, ends its sentence with `, or xs.slice() for a copy of the whole array.`
  (change 0142, §63). A hole is an element with no value.

The call form types its arguments by the same rule and the same check, so
`array<i32, 3>(1, 2, 3)` emits `array<i32, 3>(1, 2, 3)` (GLSL `int[3](1, 2, 3)`) and
`array<u32, 2>(1, 2)` emits `array<u32, 2>(1u, 2u)`, exactly what the list form emits, and
`array<u32, 2>(-1, 2)` is refused with the list's element message. `array(1, 2, 3)`, which
states no element type, infers `array<f32, 3>`: nothing declares an integer there, so §13 gives
each literal `f32`.


---

## 19. A call as a statement

A function may be called for what it does, with its result dropped. This is the shape every
side effect in a shader takes: a helper that writes a storage binding today, and the
`workgroupBarrier()`, `textureStore(...)` and `atomicAdd(...)` family that lands on the same
statement.

```ts
"use typeshade";
declare const dst: storage<array<f32>, "read_write">;

function store(i: u32): void {
  dst[i] = 1.;
}

@compute([64, 1, 1])
export function main_k(gid: builtin<"global_invocation_id">): void {
  store(gid.x);
}
```

```wgsl
fn main_k(@builtin(global_invocation_id) gid: vec3<u32>) {
  store(gid.x);
}
```

**The call lowers through the path every call takes**, so the callee, arity and argument rules
are the ones §10 and the function rules give; only the statement form is new. The IR carries
it as its own statement (`call`), and each writer spells it: WGSL takes a user function's
dropped result bare and needs the phony assignment before a value-returning builtin, since
Tint treats every such builtin as `@must_use`, so `max(a, b)` as a statement emits
`_ = max(a, b);`. GLSL ES 3.00 takes the bare call in every case. The CPU oracle, the CPU
codegen and the debug stepper evaluate the call for its effect.

**A value-returning builtin may stand alone**, as it may in TypeScript (`Math.max(a, b);` is
legal), and the optimizer drops it as the nothing it computes. **A value that is not a call
may not**: `vec3(1., 2., 3.)`, a `select`, an array fold build a value and drop it, and the
statement is refused (TS8099) with the two ways out, assign the value or remove the line. An
explicit `select(f, t, c)` is a call for the order of its arguments (Rule 7.9); as a statement it
is still refused, because it builds a value and drops it.

**`_ = f(x)` says the drop in WGSL's words** (§52) and lowers to the same `call` statement; a
right-hand side that is not a call is refused (TS8099), as the bare statement is. The editor
takes it as the compiler does. `_` is not a name the ambient library declares, since no source
of the surface gives it one, so the language service drops TypeScript's `TS2304` ("Cannot find
name '_'") on the `_` of that statement and nowhere else: `_ = max(a, 1.)` is clean, `_ = a + 1.`
reads as the compiler's one refusal, and a `_` read as a value is an unknown name, the
compiler's `TS8022`.

**A call that writes a binding or can `discard` is the one impure expression the IR has**, and
the optimizer knows it. The effect table (`src/core/passes/effects.ts`) names the bindings each
function writes, itself or through the functions it calls, a write through a method's object as
the caller's receiver (§26), and a `discard` the function can reach. Dead-code elimination keeps
a `call` statement exactly when its call has an effect, and a `let` nobody reads whose
initializer writes becomes the call statement it amounts to: `const unused = next()` still calls
`next`. An algebraic rewrite keeps an operand that holds such a call, so `clip(x) * 0` still
calls `clip` where `noise(x) * 0` is `0`. Common-subexpression elimination, value numbering and
loop-invariant motion leave a function that makes a writing call alone, and never share or move
a call that can `discard`; and a read of a binding some callee writes is never shared across the
call: two `bump(i)` in a row stay two, and a `dst[i]` read after them is a second read; nor is a
copy taken before a method changes its object, `const before = p` ahead of `p.bump()`. A struct
assembled field by field is not folded into a constructor when a field's value writes, since the
constructor would evaluate the fields in declaration order rather than the order they were
assigned. The linear inliner does not lift a helper whose prelude holds a call statement, since
splicing it ahead of the `if` that guarded the call site would run the effect on a path that
never called. Such a call, a call that can `discard` included, inside a larger expression is put
in source order before any of this runs (§26, Rule 7.9).

**What this does not cover.** The portable compute tier (§ the `portable` kernel shape) refuses
a call statement anywhere in the entry's reach: its single store is a plain assignment written
in the entry, and a store hidden in a callee is not one the fragment-GPGPU lowering can follow.

---

## 20. The length of a runtime-sized storage array

A `storage<array<T>>` has no size in its type; its length is the length of the buffer the
host binds. `xs.length` on such an array reads it at run time, as a `u32`, as WGSL's
`arrayLength` is. `.length` is the one spelling: `arrayLength(xs)` was removed (change 0112), and a
call of it is refused with `arrayLength was removed: write xs.length.` (§7, `TS8004`).

```ts
"use typeshade";
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;

@compute([64, 1, 1])
export function scale_all(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= src.length) {
    return;
  }
  dst[gid.x] = src[gid.x] * 2.;
}
```

```wgsl
if ((gid.x >= arrayLength(&src))) {
  return;
}
```

**TypeScript's spelling (change 0114, S1).** `T[]` and `Array<T>` are the same array with no
size as `array<T>`. They are accepted where `array<T>` is: a storage binding's value type
(`storage<f32[]>`, `storage<f32[], "read_write">`), the last field of a storage struct, and a
kernel function's parameter (`export function scale(xs: f32[], k: f32)`). They give the IR, the
WGSL, the GLSL, the CPU result and the host face of `array<T>`, and `xs.length` is a `u32` in
both halves. Where `array<T>` is refused, they are refused with the same code and sentence,
which names `array<T>`. `Array<T>` with another count of type arguments is `TS8002`, naming
`array<T, N>` for a list with a size. `array<T>` stays accepted until stage S4.

**`readonly T[]` and `ReadonlyArray<T>` (change 0114, S1, Amendment A2).** They are the same
array as `T[]`, accepted in the same three places, with the same IR, WGSL, GLSL, CPU result and
host face, and a `u32` `length`. `readonly` is a promise that nothing writes the array. An
element assignment, a compound assignment, an increment, a write from a local function and a
mutating method (`push`, `fill`, `sort` and the others) through it are refused in both halves
with `TS8005`, for example `Cannot write to "xs" — its type "readonly f32[]" promises that
nothing writes it. Write "f32[]" to write to it.` The remedy names the writable spelling, and for
a storage binding the whole declaration with that spelling (`storage<f32[]>`, change 0114, S3). A promise written through a type alias
names the alias and gives no remedy. The editor declares `ReadonlyArray<T>` with a read-only index
and no mutating member, so TypeScript's checker refuses the same writes (TS2542, TS2339); the
editor shows the compiler's sentence in place of TypeScript's. Where `array<T>` is refused, both
spellings are refused with the same code and sentence. `ReadonlyArray<T>` with another count of
type arguments is `TS8002`, as `Array<T>` is. `readonly array<T>` stays `TS8002`: TypeScript puts
`readonly` on `T[]` and a tuple only.

**What the operand may be** is what WGSL's `arrayLength` accepts: a pointer to a runtime-sized
array in the storage space, which is the binding itself or a trailing array field of a storage
struct (`b.xs.length` for `declare const b: storage<Buf>`). Measured on Tint,
`arrayLength(&src[0])` is refused and `arrayLength(&b.xs)` accepted, and `.length` lowers to the
second form. An element has no runtime length, and a sized array's `.length` is its size. A
`const` that names the binding (`const a = src`) is the binding, as it is in
TypeScript: nothing is copied, and `a[i]` and `a.length` read `src`.

**An unsized array outside a storage binding is not supported yet.** WGSL lets one live in the
storage address space alone (Tint: "runtime-sized arrays can only be used in the <storage>
address space"), and the compiler does not yet rewrite another place to one (OD-9). A parameter
or a result that holds one, directly or as a struct's last field, is refused as not supported
yet (TS8020), and so is a local that would hold a copy, a `let` (TS8099): read the binding by
its name instead. An exported kernel function may make the array it returns, `const out = new
Float32Array(n)` or `new Array(n).fill(v)` with `n` known when the call runs, and return `out`
(proposal 0114, S5, slices 1 and 2; §64 and §65): `out` is an array of `f32`, `i32` or `u32`,
of a vector of them, or of a struct of these, that the call binds as an array parameter of its own, and its hover reads as an array
parameter's does. It may also start empty, `const out: f32[] = []`, and grow with `push` in the
function's loops (S5d, §65). A
`uniform<array<f32>>` is refused (TS8051), and `.length` on it (TS8032) with the one fix that
works: give the type a size, `array<f32, 3>`. A sized array's `.length` stays the compile-time `i32` it always was.

**The editor gives it the same type.** The ambient `array<T, N>` declares `length` as its size
`N` when it has one and as `u32` when it has none, so the hover over `src.length` reads
`(property) length: u32`, the type `src.length * 0.5` is then refused for (TS8003), and a sized
array's hover keeps its literal, `length: 4`.

**The CPU oracle** reads the bound buffer's length, so `compile().eval` and the debug stepper
agree with the GPU. **The GLSL ES 3.00 writer has no form of it**: GLSL ES 3.00 has no runtime-sized
array (`.length()` on one is GLSL ES 3.10), so `compile()` emits no GLSL for a module with a
runtime-sized storage array and emits WGSL alone, as it did before this. The WebGL2 tier runs a
`@compute` entry that reaches it as the pass program of change 0054 (Rule 11.8). The `array-length` example is registered WGSL-only for that
reason, like `compute-reduction-twin`.

**A loop over such an array is written `for (…; i < src.length; …)`** since #203: §17 takes a
runtime bound, and the length reaches the header as `arrayLength(&src)`. When this section was
written §17 wanted a constant bound, and the remedy was to guard the invocation with `if` and
index by `gid.x`, as the example still does.

A function you declare with the name `arrayLength` is the file's own, as it is for
every name §10 removed.

---

## 21. Block scope

TypeScript scopes a `const` or `let` to its block, and two blocks may declare one name: two
sequential loops over `i`, a `p` in a loop body and a `p` in an `if` arm, an inner `p` that
shadows an outer `p` or a parameter. The front end always resolved names that way. The IR did
not follow, because it identifies a local by its name alone within a function and every
optimizer pass keys a function-wide map on it; the lowerer handed both bindings one name, and
the emit refused the module with `SD0112` at line 1 of the file (issue #38).

**Rule:** the second and later declarations of a name in one function take the IR name
`name_1`, `name_2`, and so on. The first keeps the source name. Resolution is unchanged: inside
its block an inner declaration shadows the outer one, and the code after the block reads the
outer one again. The renamed binding is always the later one, so nothing emitted before the
inner block moves.

```ts
"use typeshade";

@fragment
export function fs(): vec4 {
  let a = 0.;
  for (let i: u32 = 0; i < 4; i++) {
    a = a + f32(i);
  }
  for (let i: u32 = 0; i < 3; i++) {
    a = a + f32(i) * 2.;
  }
  return vec4(a, 0., 0., 1.);
}
```

emits the first loop over `i` and the second over `i_1`. A local that shadows a resource
binding or a module value is renamed the same way (`dst_1`), at the top of a function body
or in a nested block. The module declaration's own name stays its own, so a write through
it is still a binding write to every pass. Function parameters may shadow module values
too; the signature retains the authored parameter name, and closures read the nearest
declaration, as they do in TypeScript (Rule 3.2).

**What the rename does not change.** Diagnostics and the symbol table (hover, rename,
references) use the name as the author spelled it; a loop diagnostic about the second `i` says
`i`. A name declared twice in one scope stays refused (TS8023), including a body local
that repeats a parameter. A module value and a function parameter or body local occupy
different scopes, so their shared spelling is valid (issue #429). The debug stepper reports a local by its IR name for now, so a shadowed `p`
steps as `p_1`.

---

## 22. Constant checks on a shift amount and a divisor

Three constant forms that compile with the value of their run-time form, and one spelling the
GLSL writer owed the compound assignment.

**A shift amount outside 0 to 31 is taken modulo 32.** WGSL makes a constant amount of `<<` and
`>>` on a 32-bit integer at or past 32 a shader-creation error, and masks a run-time amount to its
low five bits; GLSL ES 3.00 leaves both undefined. The compiler folds a constant amount (a
literal, arithmetic over literals, a module const) to `amount & 31` before the IR, a negative
amount included, so no form is refused (change 0168, Rule 7.4). `x << 40` is `x << 8`, and
`x << -1` is `x << 31`. The same holds for `x >> 33`, for `x <<= 32` and for each component of a
vector amount. At module scope the amount folds the same way: `const K: i32 = 1 << 40` is 256,
`const K: i32 = 1 << -1` is -2147483648 and `const K: u32 = u32(3) >> 32` is 3. A run-time amount
passes, and the GLSL writer masks it the way WGSL does, `x << (n & 31u)`, so `x << n` with `n` at 32
is `x` on every target (Rule 11.12). An amount that the compiler proves below 32 needs no mask:
`x << (n & 15)` stays as written.

**A division or remainder by a constant zero compiles.** WGSL makes a constant divisor of zero a
shader-creation error, and gives a run-time divisor that is zero a value. The compiler gives the
constant divisor the value of the run-time divisor (change 0168, Rule 7.4, Rule 11.27). The forms
are written in a function body, in a compound `/=` or `%=`, and as the initializer of a module
const or a module variable.

- An integer form. Where an operand has a declared integer type, such a divisor gives WGSL's
  answer on every target: `x / 0` is `x`, and `x % 0` is 0. The GLSL writer spells an integer `/`
  and `%` by a run-time divisor through `_idiv`, `_irem`, `_udiv` and `_urem`, which also give
  WGSL's least `i32` over -1 and its truncating remainder of a negative operand (Rule 11.12). It
  keeps the bare operator where the compiler proves that no such operand reaches it: with
  `const n = max(count, 1)` on a `u32`, `x / n` and `x % n` stay as written, in a loop too. At
  module scope the front end folds the integer form to that value: `const K: i32 = i32(7) / 0` is
  7, and `const K: u32 = u32(7) % 0` is 0.
- A float form, written in a function. The compiler binds the numerator to a `let`, and the
  division or remainder is evaluated when the shader runs. `1. / 0.` is `let _c1 = 1.0;` and
  `(_c1 / 0.0)`, and is Infinity on the oracle and on both measured devices. `1. % 0.` is
  `(_c1 % 0.0)`.
- The cost of `1. % 0.`. It is NaN on WGSL and on the oracle, and 1 on GLSL on SwiftShader, so the
  value differs between WebGPU and WebGL2. The same difference exists for a run-time divisor of 0.
  The GLSL value is open work.
- A float form at module scope compiles. A module constant with `1. / 0.` is computed in each
  function that reads it, as `let _k_K1 = (_c1 / 0.0);` after `let _c1 = 1.0;`, and a module
  variable with it is set at the start of each entry (Rule 11.27, change 0169). The same holds for
  `1. % 0.` and the operations past the range of f32 (`exp(100.)`, `10. ** 40.`, `3e38 * 10.`,
  `3e38 + 3e38`). The value on the device may differ from the oracle's (Rule 6.3). A scalar `f64`
  constant divided by a proven zero is not supported yet: `"f64(1.) / f64(0.)" is evaluated when the
  shader runs, and a module constant has no such time. A module constant with this form is not
  supported yet. The form compiles inside a function.` (`TS8003`; `moduleRunTimeSentence`, as
  today). A vector, a matrix and a list of `f64` divided by a proven zero compile as the `f32`
  forms do.
- Where no operand has a declared type and a position that states an integer type reads the
  quotient (§13), a divisor that is zero at run time gives TypeScript's value instead, 0 (the
  owner's decision of 2026-11-17, Amendment A8 of change 0134). With
  `function gg() { return 5 | 0; }`, `let a = (-7|0); let z = gg() - 5; let j: i32 = a / z;`
  makes `j` 0. A kindless `7 / 0` is a float quotient, so `const K: i32 = 7 / 0` is refused with
  the sentence of its valid neighbour `7 / 2`: at module scope `Module const "K" is declared i32
  but its value is f32.`, and for a module variable `TS8033`, `"V" is declared i32 but its
  initializer is f32.` Issue #1965 holds that case.

The zero test is a generated helper, `_opt_div0_i32_i32_` or `_opt_div0_u32_u32_`. It evaluates
each operand once and in order, so a divisor that is a call runs once. A constant 0 as the divisor
gives 0 too, and a written integer over a written 0 is the literal 0, with no helper. A quotient of an inferred
`i32` and an inferred `u32` operand is refused where `u32()` or `i32()` reads it, and the edit
named for a read through a binding or arithmetic is an open deviation (#1467).

**A `clamp` whose constant bounds cross compiles.** WGSL makes `clamp(e, low, high)` with `low`
above `high` a shader-creation error when both bounds are constant, and GLSL ES 3.00 leaves the
result undefined. Written in a function, such a `clamp` has the value of `min(max(e, low), high)`
on every target and on the oracle: with `low` 2 and `high` 1 it is 1 at `e` 0.5, 1.5 and 3 (change
0168, Rule 11.27). The compiler writes it as `min(max(e, low), high)`. A vector pair compiles
when one component crosses. At module scope a float pair compiles the same way, and
`const K: f32 = clamp(0.5, 2., 1.)` is 1. A kindless `const K: i32 = clamp(5, 2, 1)` is a float
`clamp`, and is refused with the sentence of `clamp(5, 1, 2)`: `Module const "K" is i32, but its
initializer is f32. Cast it, e.g. i32(...), or change the annotation.`

**A float `%=` on GLSL ES 3.00** is written `x = (x - y * trunc(x / y));`, the `floatMod`
spelling the binary `%` has always taken there, because GLSL's `%` is for integers. The compound
assignment wrote `x %= y;` and the driver refused it while the WGSL beside it was fine (issue
#20). WGSL keeps `x %= y;`. The spelling holds at any width: a `vec2` target takes the same
componentwise `cell = (cell - 1.0 * trunc(cell / 1.0));`, since GLSL ES 3.00 has no float `%` for
a vector either. An integer `%=` keeps the native operator on WGSL, and on GLSL ES 3.00 it takes
the spelling its binary operator takes, `x = _irem(x, y);` for an `i32` (Rule 11.12).
`examples/gallery/block-scope/block-scope.shade.ts` carries a scalar and a vector `%=` and is the gate's
evidence on both targets.

```ts
"use typeshade";
const K: f32 = 4.;

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let bits: u32 = u32(uv.x * 255.) >> 4;
  bits <<= 2;
  let x: f32 = uv.y / K;
  x %= 0.5;
  return vec4(f32(bits) / 255., x, 0., 1.);
}
```

---

## 23. Atomics

Many invocations write one location at once in a histogram, a counter, a reduction. A plain
`bins[i] = bins[i] + 1` loses counts, because two invocations read the same old value. WGSL's
answer is the atomic type and its builtins, and this surface carries them (roadmap 0.2 item 4).

**The type.** `atomic<u32>` and `atomic<i32>` are locations in storage memory, never values. They
are declared inside a `storage<...>` binding whose access mode is `"read_write"`: an array of them,
a field of a storage struct, or a bare binding.

```ts
"use typeshade";
class Summary {
  count: atomic<u32>;
  maxBin: atomic<i32>;
}
declare const src: storage<array<f32>>;
declare const bins: storage<array<atomic<u32>>, "read_write">;
declare const summary: storage<Summary, "read_write">;

@compute([64, 1, 1])
export function histogram(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= src.length) {
    return;
  }
  const bin = u32(clamp(src[gid.x], 0., 0.999) * 8.);
  atomicAdd(bins[bin], 1);
  const before = atomicAdd(summary.count, 1);
  atomicMax(summary.maxBin, i32(bin));
}
```

**The builtins.** The location is written as the plain expression, and the WGSL writer spells
the pointer: `atomicAdd(bins[bin], 1)` emits `atomicAdd(&bins[bin], 1u)`. `atomicLoad(x)` reads
the location; `atomicStore(x, v)` writes it and returns nothing; `atomicAdd`, `atomicSub`,
`atomicMin`, `atomicMax`, `atomicAnd`, `atomicOr`, `atomicXor` and `atomicExchange` each take a
value, update the location as one indivisible step, and return the value it held before. A bare
integer literal in the value position takes the atomic's own integer type, and integer
arithmetic wraps at 32 bits. A result nobody binds is dropped behind WGSL's phony assignment, as
§19 drops any builtin's.

**What is refused, and told the fix.** An atomic is never read or assigned directly: `bins[i]`
outside an atomic builtin, as a value or as an assignment target, is TS8003 naming
`atomicLoad`, `atomicStore` and `atomicAdd`. Every atomic builtin needs read_write access, so a
binding declared `"read"` is TS8005 naming the line to write; a bare `storage<...>` binding that holds an atomic is `read_write` (Rule 6.2, change 0114, Amendment A17). A value of
another type (`atomicAdd(bins[i], 1.5)`) is TS8003, a location that is not atomic is TS8003, the
wrong number of arguments is TS8019. An atomic declared as a local, a parameter or a return
type, or inside a `uniform<...>`, is TS8099 with where it may live; `atomic<f32>` is TS8002.

**The optimizer** treats every atomic builtin as an effect: two `atomicAdd` calls on one
location are both kept, an `atomicLoad` is never shared across a store to the same binding, and
a helper that only calls `atomicAdd` on a binding counts as writing that binding in the effect
table of §19. **The CPU oracle** performs an atomic operation as a plain read and write. A
`dispatch` (§25) runs in the WebGL2 tier's passes: each invocation of the dispatch stops before
its next atomic operation, and the held operations are performed in invocation index order,
workgroup by workgroup, before any invocation runs on: the first operation of every invocation
of the dispatch, then the second (change 0054). That is one of the orders WGSL allows, and the
one the WebGL2 tier's resolve pass gives, so an append buffer fills in the same order on both. The oracle, the CPU codegen and the debug stepper agree on every kernel in the
tests, and a host reads the counts back from the arrays it bound. The
GLSL ES 3.00 writer has no form of an atomic, so a module carrying one emits WGSL alone, as in
§20; the `atomic-histogram` example is registered WGSL-only and the compile gate runs it on
Tint. A `@compute` entry that carries one and reaches no texture runs on the WebGL2 tier as its
pass program, in the phased order above (change 0054, Rule 11.8).

**`atomic<vec2u>` and the 64-bit maximum (change 0194).** An `atomic<vec2u>` holds a 64-bit
unsigned value: `x` is the low word and `y` the high word. It lives in a `storage<...>` binding
with access `"read_write"`, as an array element, a struct field or a bare binding, and nowhere
else: in `workgroup` memory, as a local, as a parameter, as a return type and inside a
`uniform<...>` it is TS8099. `atomicStoreMax(x, v)` stores the larger of the element and the
`vec2u` operand `v`, comparing `(y << 32) | x` as an unsigned 64-bit number, and
`atomicStoreMin(x, v)` stores the smaller. Both return nothing, and a vertex entry that calls one
is TS8099. They are the only atomic builtins that take an `atomic<vec2u>`: `atomicAdd(x, v)`,
`atomicLoad(x)` and the rest are TS8003 saying so, as `atomicStoreMax` on an `atomic<u32>` is
TS8003 and a wrong operand type is TS8003. The writer begins the module with
`enable atomic_vec2u_min_max;` where the type appears, and nowhere else (§50). A host reads and
writes an element as a `vec2u` tuple `[x, y]` (8 bytes, `x` first). The CPU oracle, the CPU
codegen and the debug stepper compare the two words, `y` first, then `x`; the result does not
depend on the order of the invocations. A WebGPU device that lacks the `atomic-vec2u-min-max`
feature runs the program as a request log and a resolve pass with the same result (§69). On WebGL2 a
`@compute` entry that carries one runs as its pass program: each `atomicStoreMax` and `atomicStoreMin`
is a cut of the phased order, its request is the element's word and the two words of the operand, and
the resolve folds the requests of one phase element by element, by the same order of the 64-bit value,
so the result is the same on every tier; a request in a loop is one pass for each iteration. In a
`@fragment` entry it is not supported yet on WebGL2, as every atomic is not (Rule 10.3, #2338).

```ts
"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;

@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
  const id = g.x;
  atomicStoreMax(vis[id % 64], vec2u(id, id * 7));
}
```

A function you declare with an atomic builtin's name keeps winning the call, the way the names
§10 added do, so no program that compiled before this section compiles differently.

---

## 24. Module variables

Two kinds of memory a kernel needs that are neither a resource nor a local: a value each
invocation owns for its whole run, across every function it calls (WGSL's `var<private>`), and
memory one workgroup's invocations share (WGSL's `var<workgroup>`). Roadmap 0.2 item 5,
design [#82](https://github.com/typeshade/typeshade/issues/82).

**Spelling.** A top-level `let` is a module variable. Plain, it is the per-invocation one, and
that is its only spelling: `let seed: u32 = 7` is what a module-level `let` means to a TypeScript
reader, a value this run of the program owns, and in a shader the run is the invocation.
Workgroup memory has no TypeScript counterpart, so it is always written out, as a wrapper type on
the annotation the way a resource is a `declare const` with `uniform<T>` or `storage<T>`:
`let tile: workgroup<array<f32, 64>>`. A constant may name its length, as in every written `array<T, N>` (§63). Its
outer array length may instead be an `override<u32>` name so one pipeline value specializes both the workgroup size and scratch capacity (§15). No
`declare`: `declare` stays the mark of a value the host
provides, and a module variable is the module's own.

```ts
"use typeshade";
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;

let tile: workgroup<array<f32, 64>>;
let seed: u32 = 7;

function next(): u32 {
  seed = seed * 1664525 + 1013904223;
  return seed;
}

@compute([64, 1, 1])
export function k(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
): void {
  tile[lid.x] = src[gid.x];
  dst[gid.x] = tile[lid.x] + f32(next() >> 24);
}
```

- A plain `let seed: u32 = 7` emits `var<private> seed: u32 = 7u;`. The initializer is
  optional and a constant expression by §12's measure (a literal, a module const, arithmetic or
  a math builtin over those; a list for an array, an object literal for a struct); without one
  the variable is zero. Without an annotation the type is the initializer's: `let v = 1.5` is
  an f32. An integer-written initializer (`let n = 7`, `let n = 2 * 3`) gives the variable the
  type its uses give it, as a function's `let` takes one (§13, change 0134): `let n = 0;` with
  `n += gid.x` makes `n` a `u32`, and where no use decides it is an f32. A static field that
  code writes is such a variable too (§26). A `select` or a `?:` of written numbers is no constant
  initializer here: `let n = select(0, 1, true)` stays refused with `TS8033`, as the form in a
  function takes a type from its uses (§13, change 0189) and the module variable does not.
  `let n: u32 = 7` writes the type. Any stage may use it. The space itself is never written out, and WGSL's own name for
  it could not be written anyway: `private` is a word TypeScript reserves in strict mode, and
  every module is strict.
- `workgroup<T>` emits `var<workgroup> tile: array<f32, 64>;`. It takes no initializer (WGSL
  forbids one) and is zero at the start of each workgroup. Only a compute entry, and the helpers
  it calls, may read or write it; a vertex or fragment entry that names it is refused (TS8033).
  A constant may name any count of the array, and the WGSL holds its number (§63). An override may
  name only the outer count of an array stored in workgroup memory, and it must be an integer override
  whose name is declared in the module.
- `T` is a scalar, a vector, a matrix, a sized array or a struct of those, and in
  `workgroup<T>` an `atomic<u32>` or `atomic<i32>` (WGSL allows atomics in workgroup memory; §23's
  builtins take a workgroup location too). A texture, a sampler, a runtime-sized array, or an
  atomic in a per-invocation variable is refused with the reason (TS8033).

**What a per-invocation variable is not: shared.** In JavaScript a module-level `let` is one
value every call sees. In a shader each invocation has its own copy, and nothing one invocation
writes to it reaches another. Memory the invocations of one workgroup share is `workgroup<T>`;
memory every invocation shares is a `storage` binding.

**A write that nothing keeps.** A variable that an entry reads, and that is written only in
functions that no entry reaches, is a `TS8082` warning on each such write (Rule 12.3, OD-13): the
host calls such a function by itself, so the value it writes is gone before an entry runs. The
program still compiles, and the emit is the same. For `time` written in `setTime` and read in `fs`,
it says `time is written in setTime, and no write of it reaches fs: a top-level let is per
invocation, so a write in a host call or in another file's entry never reaches fs or a later call.
Pass the value from the host instead: declare const time: uniform<f32>, and give it at the call.`
A static field that code writes is such a variable too (§26). The warning does not apply to
`workgroup<T>`, to a variable that no entry reads, or when an entry, or a function it calls, also
writes the variable. A kernel function (§65) counts as an entry here. A module with an error
reports no `TS8082`.

A write does not warn when a function that no entry reaches, the writer or one of its callers,
reaches both the write and a read of the variable: that host call observes the value. So
`waveAt(v)` with `t = v; return wave();`, where `wave` reads `t`, is silent. A read inside the write
statement itself (`time += v`, `t = t * 2.`, or in a function the statement calls, as in
`t = v + wave()`) does not count, so a write whose only read is there still warns. A write through a
call argument is the exception: another read of the variable in the statement counts, so
`return fill(a) + a[0];` is silent. So does a read in a function that the statement calls, and a
read that the called function makes through its parameter in another statement than the write, as
in `x[0] = 5.; return x[0];`. A read of another element or field counts too, as in
`this.x = 4.; return this.y;`. Giving the variable to a function that only writes it is no read, so
`fill(a); fill(a);` warns twice. A function that the module does not hold, such as a generic
function that nothing instantiates, counts in the same way: the check reads its source, and counts a
name only when it resolves by scope to the variable or to a function of the file. A generic function
inside another function counts only as part of that function. A method call whose
receiver the source does not name, such as `o.bump()`, counts each method `bump` of the file's
classes. A read of a property of
such a receiver, such as `k.n` or a destructured `n`, counts each static field `n` of those classes.

The check reads one file. It warns for a variable that the checked file declares, and it counts
only that file's entries and kernels, so `compile()` of a file and the editor on it give the same
warnings. It is silent in these cases:

- the module has no entry, so a lib file is silent although an importer's entry reads its variable;
- the only writer is a generic function or method that nothing instantiates;
- only functions that are not entries read the variable;
- the same entry writes the variable, even after its read;
- an entry writes `a[0]` and the host writes `a[1]`, since the check does not tell elements apart;
- a host function reads the variable before it writes it, since the check reads no order;
- a caller reads it in a statement before the write, as in `setTime(time + v)`;
- one arm of an `if` or `switch` writes and another reads, or the `if` condition reads it;
- the variable is declared in another file.

An error that only TypeScript reports, such as `TS2578`, does not remove `TS8082`. A write inside a
closure names the closure as the writer, such as `w`.

A lib file with its own entry warns for that entry although an importer's entry calls the writer:
the write does not reach the lib's entry.

To follow the remedy, also remove a host-called reader of the variable, such as `getTime`: a
function that reaches a binding is not callable from the host (Rule 8.20). A uniform has no
initializer, so the host supplies the initial value. A `bool` is given as `uniform<u32>`, so each
read of `x` becomes `x != 0`.

**What is refused.** A `let` with neither a type nor an initializer, a list without an array
type, a resource type without `declare` (`let x: storage<array<f32>>` is a binding that lost
its `declare`), a non-constant initializer, an initializer of another type, and a type the
space cannot hold are TS8033 with the fix. A `const` with a wrapper type is TS8033: a `const` is
a module constant (§12). A repeated name, or a name a const or a binding already has, is
TS8023. A top-level `var` stays TS8014. `perInvocation<T>`, a wrapper this section once offered
as a second way to write the per-invocation variable, was removed: one variable with two
spellings is two things to learn and one of them redundant. Writing it is TS8033,
`perInvocation<T> was removed: a top-level let is already the per-invocation variable. Drop the
wrapper and write let seed: u32.`

**In the IR and the emit.** A module variable is `ModuleDecl.vars`, not a binding: it has no
group, no binding and no layout, and `reflect()` reports nothing for it. WGSL emits it between
the consts and the bindings. GLSL ES 3.00 emits a per-invocation variable as a plain global,
which is per-invocation there too, so a fragment shader that keeps generator state in one
renders on both targets. A module that declares workgroup memory has no GLSL half yet (Rule
10.5), so `compile()` emits no GLSL for it. A module with a render entry as well also warns
`TS8015`. A compute entry that uses workgroup memory still runs on WebGL2: the program runtime
keeps each workgroup variable as memory, one copy per workgroup, and runs the entry as passes
(Rule 11.8, Rule 10.5, change 0054). The
effect table (§19) counts a write to a module variable as a write, so a helper that only writes
`seed` is a writer and no pass drops or moves the call.

A variable whose initializer holds a constant operation that WGSL refuses at module scope (`let v: f32 = acos(1.5)`) is declared with no
initializer, and each entry sets it first. On the CPU the variable still starts from its
initializer. An initializer of doubles folds to its pair of `f32` words, as a constant does (§12):
`let origin: f64 = f64(0.1) * 3.;` emits the pair. One with no finite pair is set by each entry.

**On the CPU.** The oracle runs one invocation per call. A per-invocation variable starts from
its initializer at every host-facing call, and keeps its value across the calls that
invocation makes inside the module. Workgroup memory is one implicit workgroup's for the
module's lifetime: zero when the module is compiled, then whatever the invocations left in
it. A barrier, and the lockstep `dispatch` that gives one invocation another's slot to read,
is §25; a kernel without one should touch its own slot, as `workgroup-scratch.shade.ts` does.
The oracle, the CPU codegen and the debug stepper agree.

---

## 25. Barriers, and running a workgroup on the CPU

`workgroupBarrier()` and `storageBarrier()` are the two statements that make workgroup memory
(§24) useful: every invocation of the workgroup runs the statements before the barrier, then
every one runs on, and what each wrote before it is what every other reads after it. Roadmap
0.2 item 5, design [#82](https://github.com/typeshade/typeshade/issues/82), step 2.

```ts
"use typeshade";
declare const src: storage<array<f32>>;
declare const sums: storage<array<f32>, "read_write">;

let tile: workgroup<array<f32, 64>>;

@compute([64, 1, 1])
export function reduce(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
  wid: builtin<"workgroup_id">,
): void {
  tile[lid.x] = src[gid.x];
  workgroupBarrier();
  for (let stride: u32 = 32; stride > 0; stride /= 2) {
    if (lid.x < stride) {
      tile[lid.x] = tile[lid.x] + tile[lid.x + stride];
    }
    workgroupBarrier();
  }
  if (lid.x === 0) {
    sums[wid.x] = tile[0];
  }
}
```

**A barrier is a statement.** It takes no argument and has no value: `const x = workgroupBarrier()`
is TS8034. Both emit bare on WGSL, `workgroupBarrier();`, and never behind §19's phony
assignment. GLSL ES 3.00 has no compute stage, so `compile()` emits no GLSL for a compute entry.
The program runtime's WebGL2 tier runs the entry as passes, cut at each barrier (Rule 10.5,
change 0054).

**Where it stands.** WGSL requires a barrier in uniform control flow in the compute stage, and
this surface states the same two rules at the call: in a compute entry or a function it calls,
never in a vertex or fragment entry, which has no workgroup (TS8034); and never under a branch
on a value the invocations do not share, which is how a workgroup waits forever (TS8052). The
second rule used to refuse every `if` and `switch` body; it is the uniformity analysis of §54
now, so a branch on a uniform buffer value or on `workgroup_id` is accepted, and the `if` above,
on `local_invocation_id`, holds no barrier. A `for` whose bound every invocation shares (a constant, a
uniform, `workgroup_id`) is uniform and allowed, unless a `break` or `continue` taken under a
value the invocations do not share leaves it early (§54); one bounded by `local_invocation_id` is
not, and a barrier in it is TS8052, which is the shape the reduction above needs: the loop steps by `/= 2`, one of §17's four counted steps. The optimizer
treats a barrier as an effect (§19), so it is never dropped, merged or moved, and no read of
workgroup memory crosses it.

**Running it on the CPU.** The oracle runs one invocation per call, and a barrier has no one to
wait for there: calling `fns.reduce(...)` on a kernel with a barrier throws and names
`dispatch`. `compileModule(m).dispatch(entry, workgroups)` and `compileModuleJs(m).dispatch(...)`
run a compute entry over `workgroups` workgroups of its declared size (one number for a 1-D
grid, or the three counts), in the passes the WebGL2 tier runs (change 0054). A pass runs each
live invocation of the dispatch until its next barrier, its next atomic operation, or a point
where the write log of four entries could be full. It reads memory as the pass began plus its
own writes, and its writes land, in invocation index order, once every invocation has run. An
invocation at a barrier waits until every live invocation of its workgroup has arrived, and the
held atomic operations are performed in invocation index order between passes (§23). A data
race therefore reads the value from the start of the pass, one of the values WGSL allows. An
entry the pass cannot cut yet (an atomic operation inside `&&`, `||` or `?:`, or a function that
reaches one and takes an `inout` parameter) runs in lockstep instead: each invocation of a
workgroup runs until its next barrier or atomic operation, one after another. The builtin parameters are filled in
(`global_invocation_id`, `local_invocation_id`, `local_invocation_index`, `workgroup_id`,
`num_workgroups`), workgroup memory starts zero for each workgroup, a per-invocation variable
at its initializer for each invocation, and the bindings are the ones `setBinding` supplied,
arrays written in place and a scalar handed back. The result names the workgroups, the
invocations and the barrier phases. A kernel with no barrier may still be run one invocation at
a time through `fns`.

**Divergence is an error.** Invocations of one workgroup that do not agree about a barrier,
some returning before it or waiting at a different one, are a program WGSL forbids and a GPU
hangs on. `dispatch` throws instead, naming the barrier's line and the counts:
`workgroupBarrier() at line 14 was reached by 61 of 64 invocations of workgroup (0, 0, 0); 3
returned before it.` This is the first divergence report roadmap item 21 asks for. The debug
stepper steps one invocation alone and refuses a barrier with the same words as a direct call:
the values past it would be ones no workgroup produces.

**Also in this step.** A call that returns nothing can no longer initialize a local:
`const x = store(1)` emitted `let x = store(1u);`, which Tint refuses, with no diagnostic; it is
TS8003 now with "call it on its own line".

---

## 26. Classes with methods, a constructor and static functions

Nullable constructors, fields, methods, accessors and callable fields follow §76 (change
0098). Access-control and readonly rules still apply. Uninitialized nullable instance fields
start null, or undefined when admitted; static optional data remains refused as module state.


Parameters of methods, constructors and accessors have the same value-local reassignment
as plain functions (Rule 8.8). A constructor's parameter property receives its input before
the body runs; rebinding that parameter in the body does not rebind that field.

A class stays a struct (§2): its fields are the struct's fields, with their attributes and
layout, and the object literal still builds one. What a class may now also declare are
functions of the module: methods, a constructor and static functions. Design
[#86](https://github.com/typeshade/typeshade/issues/86); this is its first step.

```ts
"use typeshade";
class Ray {
  origin: vec3;
  dir: vec3;
  hits: u32 = 0;
  constructor(origin: vec3, dir: vec3) {
    this.origin = origin;
    this.dir = normalize(dir);
  }
  at(t: f32): vec3 {
    return this.origin + this.dir * t;
  }
  static up(): vec3 {
    return vec3(0., 1., 0.);
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const r = new Ray(vec3(uv, 0.), vec3(0., 0., 2.));
  return vec4(r.at(1.) + Ray.up(), f32(r.hits));
}
```

**What each one lowers to.** A method is a function whose first parameter is the struct, and
`this` reads as that parameter: `Ray_at(self_: Ray, t: f32) -> vec3<f32>`, with `this.origin`
spelled `self_.origin`. The call `r.at(1.)` is `Ray_at(r, 1.0)`. A static function is a
function with no receiver, `Ray_up()`, called on the class: `Ray.up()`. The constructor is
`Ray_new(origin, dir) -> Ray`: it starts from the zero struct, assigns each field initializer
in declaration order (`hits: u32 = 0`), runs the body with `this` as that local, and returns
it; `new Ray(a, b)` is a call of it. A class with no constructor still answers `new P()` with
the zero struct and its field initializers, spelled out on both targets since GLSL ES 3.00
leaves a bare declaration undefined. `r` is a `const` that `Ray_at` only reads, so
`Ray_at` takes it as a plain struct parameter, as both targets take one; a
receiver that is a place is read in place (below). Both targets spell a struct constructor, so both carry every one of
these as written; the IR is the functions and structs it already had, so the oracle, the CPU
codegen and the debug stepper run them unchanged.

```wgsl
fn Ray_at(self_: Ray, t: f32) -> vec3<f32> {
  return (self_.origin + (self_.dir * t));
}
fn Ray_up() -> vec3<f32> {
  return vec3<f32>(0.0, 1.0, 0.0);
}
fn Ray_new(origin: vec3<f32>, dir: vec3<f32>) -> Ray {
  let _cse0 = vec3<f32>(0.0, 0.0, 0.0);
  var self_: Ray = Ray(_cse0, _cse0, 0u);
  self_.hits = 0u;
  self_.origin = origin;
  self_.dir = normalize(dir);
  return self_;
}
```

The constructor starts from the zero struct spelled out, since GLSL ES 3.00 leaves a bare
declaration undefined where WGSL zeroes it, and a field the body never assigns has to read the
same on both. A struct with a matrix field falls back to the bare `var self_: M;` (the zero of a
matrix is not spelled yet), which is WGSL's zero and GLSL's undefined value, as any local
declared without an initializer is today.

**A class means one thing wherever it stands** (Rule 8.29, change 0110). A class is its struct
and its functions. What holds for a struct holds for the class's fields, and what holds for a
function holds for its constructor, its methods, its accessors and its static functions. That is
true in every place a struct or a function can be: a binding, a local, a workgroup variable, a
kernel function's array, a `Buffer`, the host face, the CPU tier, the oracle, the host view,
reflection and a package. `new Ray(a, b)` is a call of `Ray_new` wherever you write it. A method
that changes its object writes the object you call it on, as a function that writes its object
parameter does (§70, change 0142), so `voices[v].tick()` in a kernel function's loop writes `voices` at `v` (§65).
Where a host may call a function (§64), the same conditions decide for a method, and a method
that fails one has the reason a function would have. The rule claims no more than that: a method
that reaches a binding, a workgroup variable or a builtin that a host call does not run yet has no host call yet, a
host call of a method runs on the CPU tier and never dispatches, and a read of a `Buffer` is
asynchronous. The class arm of `bun run gate:differential` holds the rule. For each exported class
of the examples and of `journeys/class-twins/` it writes a twin module that builds the class with
`new` and calls each member a host could call, in an entry and in a kernel function's loop, and it
calls the member on the host class too (§64). Every result and every field after the call must be
the oracle's bits on WebGPU, on WebGL2, on the CPU tier and on the host, or within the room a row
of the determinism report leaves (§38). A member the host may not call must be refused by the host
class with the same reason.

**A method that reads its object reads it in place** (Rule 8.28, change 0103). When the object
is a place (a `let` local, on WGSL any struct or array local (change 0105), a module variable, a uniform, a storage element, or a field or an
element of one of those), the call does not copy it. WGSL takes it as a pointer into the
place's address space, with one copy of the function for each space its calls use:
`fn Ray_at(self_: ptr<uniform, Ray>, t: f32)` called as `Ray_at(&cam, 1.0)`, and
`ptr<storage, Ray, read>` for an element of a `read` binding. When its calls use more than
one, each copy takes its space as a suffix, `Ray_at_uniform` and `Ray_at_storage_read`, and
`Ray_at_value` is the copy that still takes its object by value. GLSL ES 3.00 has no pointer, so for a module-scope place it calls a copy of the
function that reads the place by its name, with each index passed as a parameter that the call
evaluates once: `cam.at(1.)` is `Ray_at_cam(1.0)`, which reads `cam.origin`, and
`rays[i].at(1.)` is `Ray_at_rays_at(i, 1.0)`. The uniform block is no longer rebuilt whole at
the call, and a method on an element of an emulated storage binding compiles. GLSL ES 3.00 declares a struct
or fixed-size array local that a call takes as a place at module scope, under a name of the
compiler's own, and calls the copy that reads it by that name (change 0199): `acc.sum()` on a
local `acc` of `fs` is `Acc_sum_fs_acc()`, which reads `fs_acc.v[i]`.

A copy also remains where the place can change while the method runs: when the method, or a
function it calls, writes the place by its name; when another argument of the call is a
reference the callee writes through to the same place; and for a workgroup variable or a
`read_write` storage element, when the method runs a barrier. So no program computes another
value. A function of the file takes a struct or an array argument the same way (§70).

**A local that only reads a place reads it in place** (Rule 8.28, changes 0104, 0105 and 0142).
`const q = items[i]` names the element. An element is an object, so `q` is a second name of that
place (rule 1 of §70): the front end emits no declaration, and each read of `q` reads the
element. An index that is no literal is evaluated once, where `q` is declared, into a name of the
compiler's own, `_at`. A call handed `q` is handed the element, by pointer on WGSL. On WebGL2 the
element of an emulated storage binding is then read one field at a time, which compiles where the
copy was refused. A write to the element shows through `q`, and a write through `q` shows in the
element, as in JavaScript: `items[1].a = 5.` does not reach `const q = items[0]`, and
`items[0].a = 5.` does. `q` is the place across a barrier, and it reads the element where `q` is
read. A statement that puts another object at the place while `q` is read is `TS8099` (rule 5 of
§70).

```wgsl
for (var i: i32 = 0; (i < 4); i = (i + 1)) {
  let _at = (u32(i) + base);
  acc += ((items[_at].a * items[_at].b) + items[_at].c[(i & 3)]);
}
```

**A struct or array local is a place**, on WGSL. `const ship = new Ship()` would be a WGSL `let`,
which has no address, so each method called on it would copy it. It is a `var` that nothing
writes, so `ship.total()` is `Ship_total(&ship)`.

**A struct a call returns is written where it goes**, on WGSL. `best = probe(k)` and `let h =
probe(k)` call `probe_into(&best, k)` and `probe_into(&h, k)`, a copy of `probe` that stores each
value it returns through the pointer. A constructor builds its object in its `self_` and returns
it, so `let p = new P(2.)` builds `p` itself: `P_new_into(&p, 2.0)` writes `(*_dst).x` where
`P_new` wrote `self_.x`. A module variable or a `read_write` storage element is a destination too,
`out[g.x] = probe(k)` is `probe_into(&out[g.x], k)`, when `probe` and what it calls do not name it.
The call keeps its copy when an argument reads the destination or writes a name it is spelled
with. GLSL ES 3.00 keeps the return, since its `out` parameter is a copy back.

**Names.** The emitted name is `Struct_member`. A top-level function of that name is TS8023,
naming both. `self_` is the name the object takes in the emitted function (`self` itself is
on WGSL's reserved-word list, as `this` is); a parameter called `self_` is refused.

**A method that changes its object takes it by reference.** A method that assigns to `this`
takes its object as a parameter the callee writes THROUGH, and the call is a plain statement.
GLSL ES 3.00 spells that with the qualifier it has, `inout Particle self_`; WGSL has no such
qualifier and spells it as a pointer, `self_: ptr<function, Particle>`, read through as
`(*self_)`. The IR says which parameters are written and nothing about how a target spells it.
A function of the file takes a place the same way when it writes its object parameter, with
no mark (§70, change 0142): `function step(p: Particle, dt: f32)` called as
`step(ps[gid.x], 0.5)` is the method above with its object named. A method's own parameters
are values at stage 1, and a write through one is `TS8018`. A call counts its object as one of
its references when it checks that no two name one object (`TS8074`, stage 2). A method that
hands its object, or a field or an element of it that is an object, to a parameter the callee
writes, `bump(this.child)`, writes its object as an assignment to it does, and takes it by
reference: `bump(&(*self_).child)` on WGSL. On GLSL ES 3.00
a module variable handed to such a method is written by its name, through a copy of the
function, `Particle_step_p(0.5)` for `p.step(0.5)`, and not copied in and out.

```ts
class Particle {
  pos: vec2;
  vel: vec2;
  step(dt: f32): void {
    this.pos = this.pos + this.vel * dt;
  }
}
@compute([64, 1, 1])
export function k(gid: builtin<"global_invocation_id">): void {
  ps[gid.x].step(0.5);
}
```

```wgsl
fn Particle_step(self_: ptr<storage, Particle, read_write>, dt: f32) {
  (*self_).pos = ((*self_).pos + ((*self_).vel * dt));
}
fn k(...) {
  Particle_step(&ps[gid.x], 0.5);
}
```

```glsl
void Particle_step(inout Particle self_, float dt) {
  self_.pos = (self_.pos + (self_.vel * dt));
}
// Particle_step(ps[i], 0.5);
```

The receiver has to be a place a function may write: a `let` local, a `const` whose initializer
built its value (below), a module variable, a storage element, or `this` inside a constructor or
another changing method, or a field or an element of one of those. Which methods change their
object is read from their bodies, to a fixpoint over every class of the file at once: one that
assigns to a field of `this` (or `++`/`--` on one), one that calls such a method or reads such a
getter on `this` or on a field or an element of it, whatever class that field is, and one that
reaches such a body through `super`. The effect table (§19) counts a
write through a reference as it counts any other, and names it as the CALLER knows it:
`ps[gid.x].step(dt)` writes `ps`, because `step` writes its receiver and the receiver is reached
through `ps`.

**It may return a value** (Rule 8.10), as any method may. A random-number generator is the
shape: `next()` advances the state and returns the draw. The reference is what carries the object
back, so the return is free, and the emitted function is WGSL's own idiom for a generator,
`fn Rng_next(self_: ptr<function, Rng>) -> f32`, and GLSL ES 3.00's, `float Rng_next(inout Rng
self_)`, when its object is no local. For the local `rng` below, GLSL ES 3.00 calls
`Rng_next_fs_rng()`, which writes `fs_rng` by its name (change 0199). On its own line the value is dropped and the write kept; anywhere a value goes, it is
one.

```ts
"use typeshade";
class Rng {
  state: u32;
  next(): f32 {
    this.state = this.state * 747796405 + 2891336453;
    return f32(this.state >> 8) / 16777216.;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let rng: Rng = { state: u32(uv.x * 1000.) };
  const grain = vec2(rng.next(), rng.next());
  const spark = uv.y > 0.5 ? rng.next() : 0.;
  return vec4(grain, spark, 1.);
}
```

```wgsl
fn fs(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  var rng: Rng = Rng(u32((uv.x * 1000.0)));
  let _seq0 = Rng_next(&rng);
  let _seq1 = Rng_next(&rng);
  let grain = vec2<f32>(_seq0, _seq1);
  var _seq2: f32;
  if ((uv.y > 0.5)) {
    _seq2 = Rng_next(&rng);
  } else {
    _seq2 = 0.0;
  }
  let spark = _seq2;
  return vec4<f32>(grain, spark, 1.0);
}
```

**A call that writes runs in source order** (Rule 7.9). TypeScript evaluates `vec2(rng.next(),
rng.next())` left to right, and so does WGSL; GLSL ES 3.00 fixes that order for a call's
arguments and leaves it open for an operator's operands (§5.11). So a call that writes, inside a
larger expression, is bound to a `let` of its own ahead of the statement, in the order the source
evaluates it, and the statement reads the temporary: the two draws above are two lets, first to
last, on both targets. An operand evaluated before such a call that reads what the call changes
is bound ahead of it, so `rng.state + rng.next()` adds the state from before the draw. A call
TypeScript runs conditionally keeps its condition: an arm of `?:` is an `if` rather than WGSL's
`select`, which would evaluate both arms, and the right operand of `&&` or `||` is an `if` on the
left one. `select(f, t, c)` is a call, so it runs `f`, `t` and `c` in that order and keeps no
condition: a call that writes in `f` or in `t` runs whatever `c` is. A call that is the whole of its statement (`const a = rng.next()`, the value of an
assignment or a `return`, a condition, a selector, a call statement) stays where it is. This is
the same for a helper that writes a storage binding or a module variable and for an atomic, which
could write from inside an expression before any of this (§19, §23, §24). A value that the compiler
itself holds in a temporary (the left operand of `??`, the receiver of `?.`, an argument that the
called function does not take) keeps its place in the same order: in `ga[0] + (maybe() ?? 3.)` the
read of `ga[0]` runs before `maybe()`, and in `[a, xs[f() ?? 0]] = [1., 2.]` the store of `a` does. An object argument is no such read, since
JavaScript passes the object: in `p.mul(p.add(2.))` the method reads the field that `add` wrote. A later argument that may write
into the object and also put another object in its place is refused (`TS8099`), since no target keeps
the old one. A `while` condition
runs on every iteration, so nothing
in it can move ahead of the loop: a call that writes may be one side of its comparison,
`while (rng.next() < 0.9)`, and anything deeper is TS8006 with the remedy.
`examples/gallery/rng-method/rng-method.shade.ts` is the gate's evidence, on Tint and on a real WebGL2 driver.

It returned nothing while the struct itself was what came back, and until this a method that
wrote `this` and returned a value was TS8035 at the write, "A method that changes its object
returns nothing (§26)".

**One WGSL function per address space.** The address space is part of a WGSL pointer's type:
`ptr<function, T>` and `ptr<storage, T, read_write>` are different types, and a function
declared for one cannot be handed the other. So a method called on receivers in two spaces is
emitted twice, `Particle_step_function` beside `Particle_step_storage`, each call naming the one
it needs. One space and the function keeps its plain name, which is every module in the corpus
but one. None of this reaches the IR or the GLSL, which writes a single `inout` function: it is
the WGSL backend's own pass, and it is monomorphisation, the same answer §30 gives generics.

This is what a method that changes its object looks like now. It took the struct and RETURNED
it until the reference landed — `Particle_step(self_in: Particle, dt: f32) -> Particle` opening
with `var self_ = self_in` and closing with `return self_` — and the call site read the
receiver, called, and stored the result back: three copies of a struct for one method that moves
a point. `examples/gallery/orbit-inout/orbit-inout.shade.ts` is the gate's evidence for the render pair, on Tint and
on a real WebGL2 driver; `examples/gallery/particle-step/particle-step.shade.ts` for the compute one.

**`this`.** Inside a method that reads, `this` is the read-only first parameter; inside a method
that changes its object it is that parameter, written through; inside a constructor it is the
local being built. Inside a static member it is the class the call names (Rule 8.13): the class
that declares the member, or one that inherits it (below), so `this.K`, `this.f()` and
`this.count += 1.` name its statics and `new this()` builds it; `this` as a value there, and
`this` in a top-level function, is TS8035.

**Access modifiers.** `public` is accepted and means nothing to the shader. `private` and
`protected` are enforced here (Rule 8.15, below), as `readonly` is (Rule 8.14) and a private name,
`#x`, is (Rule 8.12): the front end does not run the checker, and without these a program
TypeScript refuses would compile. They were accepted and meant nothing until this.

**Refused, with the fix (TS8035).** A static block (give each static field its value where it
is declared), a static field holding a function (a static method), a decorator on a method (an
entry is declared at the top level, not on a class), an `async` or generator method, two bodies for one constructor
or one method, in a class or in the class a mixin returns (overload signatures above the one
body compile), a static and an instance method of one name (they would be emitted under one
name), an `abstract` member written with a body or an initializer (remove `abstract`, or the
body), an `abstract` method or accessor in a class that is not abstract or in the class a mixin
returns (mark the class abstract, or give the member a body), an `abstract` overload signature
of a method whose body is not (remove `abstract`), a class that is not abstract and leaves an
abstract method or accessor of its base unimplemented (write it there), a call of a method on
the class or of a static function on a value, a member the class does not have, a field called as a method and an accessor called as
one, a member a class that extends declares as another kind than its base does, a method that
changes its object called on a `const` whose value something else may hold, a parameter or a
value that is dropped, one that returns nothing used as a value, and a parameter named `self_`.
A field holding an arrow function was on this list; it is the method it is written as now
(below). A write to
`this` in a base's body called through `super` was refused too, since that body read its object
only; it takes the object by reference now, as any method that writes it does (below). A class
with only static functions and no fields is a namespace of functions (below). `abstract` and
`extends` are a struct's base since roadmap item T5. A `new`
on anything but a class the file declares is TS8035 too, and says what its target is (below);
one on a name nothing declares is an unknown name, TS8022.

### `new` is how a class is built, and the refusals say why

A class the file declares is built with `new`, everywhere a value goes: with a constructor,
without one, with field initializers, inside a method, as an argument, and on a derived class.
There is no shader rule against it. A class is a struct and a constructor is a function, so
`new P(1., 2.)` is `P_new(1.0, 2.0)` and nothing is allocated.

A class may have no instance fields. `class Empty {}` can be built with `new Empty()`, and a
method-only class can call its methods through `this` and through an instance as usual. The
authored value has no data fields: the CPU and host calls see `{}`. GPU lowering supplies an
internal `u32` carrier, hidden from source member lookup, inheritance and the host interface.
Reflection reports an empty field list with a four-byte natural footprint or sixteen bytes
under std140, so nested fields and arrays retain the correct offsets and stride. A derived
class with real fields receives no carrier inherited from an empty base (Rules 8.9 and 8.21).

A `new` finds its target as TypeScript does, from where it is written (Rule 2.1): the innermost
declaration of the name, what another block of a namespace around it exports, and a dotted name
through what the namespaces it names export. `new (C)()` is `new C()`. What the target is, once
it is not a class, is said once for the file, in a generic body lowered for several type
arguments and in a body no call lowers alike; a class of statics alone and the wrong arguments
are said where a body that builds it is lowered. In the editor each is one diagnostic, the
compiler's, with TypeScript's report of the same `new` merged into it (TS7009, TS2351, TS2693,
TS2511, TS2708 and TS7017), and its report of any name in the target (TS2304, TS2339):

| written | what it says |
| --- | --- |
| `new Date()`, and nothing declares `Date` | `TS8022`: `Date` is an unknown name, as it is in any other position, and the name a misspelled one is spelled like is a class, never a value: `new Pos()` beside a parameter `pos` names none |
| `new vec3f(1., 2., 3.)`, `new f32(1)` | `TS8035`: a WGSL constructor is called without `new`, `vec3f(1., 2., 3.)` |
| `new sampler()`, `new texture_2d<f32>()` | `TS8035`: it is a type, not a value, and WGSL gives it no constructor |
| `new Number(1)` | `TS8035`: it is a type the library declares for TypeScript's own use, not a value |
| `new Array(4)` with no `fill` | `TS8099`: `"new Array(4)" makes an array of holes in JavaScript, and a hole is not supported yet. Fill it: new Array(4).fill(v).` (change 0114, S2; §63) |
| `new Symbol()` | `TS8035`: it is no class a shader has, which the library declares for TypeScript's own use |
| `new F()` on a function, `new Math.sin(1.)` | `TS8035`: `F` is a function, which is called without `new`, `F()` |
| `new E()` on an enum | `TS8035`: an enum's values are its members, `E.A` |
| `new c()` on a local or a parameter, `new PI()`, `new E.A()`, `new N()` on a namespace, `new T()` on a type parameter | `TS8035`: it is a value, a namespace or a type parameter, and not a class |
| `new Math()`, `new console()` | `TS8035`: it is an object of functions, and one of them is called, `Math.sin(x)` |
| `new A()` on `const A = B`, or on `const A = class {…}` | Nothing more: the declaration is refused, since a class is no value |
| `new g()` on a function the file imports | `TS8035`: `g` is a function, which is called without `new`, `g()`, in the compiler and in the editor, which both read the file with what it imports (§68). An import neither follows is its own `TS8072`, and the `new` and the local it builds add nothing |
| `new M()` on a mixin applied to a class, `const M = Tinted(B)` | `TS8035`: it is built through a class that extends it, `class C extends M {}` (§29) |
| `new Math.Foo()`, `new C.q()` | `TS8022`: `Math` has no member `Foo`, `C` no static member `q` |
| `new I()` on an interface or a type alias | `TS8035`: it is a type, not a value, and carries no constructor; write the object literal or declare it as a class |
| `new S()` on `type S = vec3` | `TS8035`: its target is built without `new`, `vec3()` |
| `new S()` on an `abstract` class | `TS8035`: there is no instance of it to build; construct a class that extends it |
| `new P(1., 2.)` where `P` declares no constructor | `TS8019`: TypeScript's implicit constructor takes no arguments; declare one, or write the fields |
| `const K = new P(1.)` or `const K = g()` at module scope, or in a static field (`this.f()` included) | `TS8003` from the constant's own check: a module constant is folded before any function exists, so build the value inside the function that reads it. A module `let` says it as `TS8033`, and a read or a write of `K` adds nothing |

The module-scope row follows from WGSL, whose module scope calls no function the module declares (Tint:
"user-declared functions cannot be called at module-scope"). The rest are TypeScript's own
refusals. A constructor refused where it is written, at its signature or for the name it would
be emitted under, is not refused again at the `new`; any other `new` with no constructor to call
is `TS8035` "has no constructor here" and is never dropped without a word. A program of more than
one file builds a class as one file does: its files are linked into one module first (§68), where
a multi-file program once lowered no class function. Until proposal 0008 every refusal but the
statics one was `TS8013`, and every target the file did not declare as a class was told that
`new` "allocates a JS object, which a shader has no heap for": `new P(1., 2.)` on the file's own
class allocates nothing either.

**In the editor.** Hover on a method, at its declaration or a call, reads `(method) Ray.at(t:
f32): vec3`; on `new Ray(...)`, `constructor Ray(origin: vec3, dir: vec3): Ray`; go to
definition from `r.at` lands on the method. The TypeScript checker already knows a class's
members, so the language service adds nothing for them and the compiler's symbols record each
method under its class name.

A cycle through method calls is accepted (Rule 8.4, §4). It reached Tint before change 0163, and a
chain through a changing method, `v.setX(1.).setY(2.)`, reached it until it compiled (below).

### Getters and setters

A `get` or a `set` accessor is a function of the module, one for each half: `get area()` is
`Rect_get_area(self_: Rect)`, and `set width(v)` is `Rect_set_width(self_, v)` (Rule 8.11). A
read `r.area` calls the getter; an assignment `r.width = 4.` calls the setter with the new value,
and a compound assignment, `++` and `--` read the old value through the getter and write the new
one through the setter. A setter that assigns a field changes its object, so it takes it by
reference, as a method that does (§26 above); so does a getter that fills a cache.

```ts
"use typeshade";
class Temperature {
  #celsius: f32 = 0.;
  get celsius(): f32 {
    return this.#celsius;
  }
  set celsius(v: f32) {
    this.#celsius = max(v, -273.15);
  }
  get fahrenheit(): f32 {
    return this.#celsius * 1.8 + 32.;
  }
  set fahrenheit(v) {
    this.celsius = (v - 32.) / 1.8;
  }
  static get boiling(): Temperature {
    let t = new Temperature();
    t.celsius = 100.;
    return t;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let t = new Temperature();
  t.fahrenheit = 212. * uv.x;
  t.celsius += 5.;
  return vec4(t.celsius / Temperature.boiling.celsius, t.fahrenheit / 212., 0., 1.);
}
```

```wgsl
fn Temperature_get_celsius(self_: Temperature) -> f32 {
  return self_.celsius;
}
fn Temperature_set_celsius(self_: ptr<function, Temperature>, v: f32) {
  (*self_).celsius = max(v, -273.15);
}
fn fs(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  var t: Temperature = Temperature_new();
  Temperature_set_fahrenheit(&t, (212.0 * uv.x));
  Temperature_set_celsius(&t, (Temperature_get_celsius(t) + 5.0));
  ...
}
```

Either half's annotation types the other when one has none, as in TypeScript: `set
fahrenheit(v)` takes the getter's `f32`. When neither half writes a type, the getter's body says
it (Rule 8.19, §14) and the setter's value takes it, as TypeScript types it: `v` below is an `f32`
because `level` returns one, and an assignment that needs the type before the getter's body is
lowered lowers it first.

```ts
"use typeshade";
class Gauge {
  #raw: f32 = 0.;
  get level() {
    return this.#raw * 0.5;
  }
  set level(v) {
    this.#raw = v * 2.;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let g = new Gauge();
  g.level = uv.x;
  g.level += 0.25;
  return vec4(g.level, 0., 0., 1.);
}
```

A static accessor is a function with no receiver, read on the class, `Temperature.boiling`. The
nearest class of a chain that declares either half of an accessor owns both, so a class that
overrides the getter alone has no setter, as in TypeScript.

Refused, with the fix: a read of an accessor with no getter and a write of one with no setter
(declare the other half); a setter's value with no type and no getter, which TypeScript would
type `any`, or beside a getter that returns nothing (write `set x(v: T)`); and a write into what
a getter returns, `t.pos.x = 1.` (TS8018): the getter hands back a copy, so the write would be
lost where TypeScript changes the object; assign the whole property instead.

### Private names

A member written `#x` is private to its class (Rule 8.12). WGSL and GLSL ES 3.00 have no private
member and no `#` in a name, so it is emitted without the `#`: the field `#count` is the struct
member `count`, the method `#step` is `Cls_step`, the static `#K` the constant `Cls_K`. What keeps
it private is the front end, which lets `#x` be named only inside the body of the class that
declares it, TypeScript's own rule. A private field and a public accessor of one name is the
ordinary pairing, and the two do not meet: `count` the member, `Counter_get_count` the getter.

```ts
"use typeshade";
class Counter {
  #count: u32 = 0;
  static #limit = 100;
  get count(): u32 {
    return this.#count;
  }
  increment(): void {
    this.#count = this.#clamped(this.#count + 1);
  }
  #clamped(n: u32): u32 {
    return min(n, u32(Counter.#limit));
  }
}

@fragment
export function fs(): vec4 {
  let c = new Counter();
  c.increment();
  c.increment();
  return vec4(f32(c.count) / 2., 0., 0., 1.);
}
```

A public name never reaches a private member, so `c.count` above is the getter and never the
field; an object literal cannot build a class with a private field (build it with `new`), and
neither can a plain object on the host (§64), and a spread and a destructuring pattern leave the
private fields out, as TypeScript's do. Refused: `#x` named outside its class body (TS8035), and
two members of one class chain that would share an emitted name, `#x` beside `x` or a `#x` a
class and one it extends both declare (TS8010 for a field, TS8035 for a function).

A host sees the same pairing (change 0109, Amendment 2). The view of an exported class declares
the field as itself, `#count: u32;`, beside the getter `get count(): u32;`, and `tsc` takes the
two. An instance built with `new` holds the field as its own property under the string key
`"#count"`, so `c.count` on the host is the getter too. A plain object of the fields has no such
key, and the host's check refuses it with the reason: build the value with `new`.

### Parameter properties, a field's type from its initializer, and `readonly`

`constructor(public x: f32, public y: f32) {}` declares the fields `x` and `y` where the
constructor stands, and the constructor assigns them from its parameters before the field
initializers run (Rule 8.14). `private`, `protected` and `readonly` declare one too. A field
written without a type takes the one its initializer names: `true` and `false` a `bool`, `new P()`
the struct `P`, `vec3(0.)` or `u32(1)` that type, and a float-written number an `f32`. An
integer-written number (`hits = 0`, `n = 2 * 3`) gives the field the type its uses give it, as a
`let` takes one (Rule 5.1, §13, change 0134): `this.hits += vi` makes it a `u32`, and where no use
decides it is an `f32`. A field initialized by a `select` or a `?:` of written numbers
(`hits = select(0, 1, true)`) is not read this way: it stays `TS8010`, and so does such a static
field with `TS8033` (§13, change 0189). A static field that code writes is a module variable and
takes its type the same way (§24). One
whose initializer names no type, `a = f(x)`, is TS8010 with the fix, `a: T = ...`; before this
it was dropped from the struct with nothing said where it was declared, and every use of it read
as an unknown field.

```ts
"use typeshade";
class Particle {
  age = 0.;
  alive = true;
  vel = vec2(0.);
  constructor(
    readonly id: u32,
    public pos: vec2,
  ) {}
  step(dt: f32): void {
    this.age += dt;
    this.pos += this.vel * dt;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let p = new Particle(7, uv);
  p.vel = vec2(1., 0.);
  p.step(0.5);
  return vec4(p.pos, p.age, f32(p.id));
}
```

A `readonly` field may be assigned in a constructor of the class that declares it and nowhere
else (TS8005), which is TypeScript's rule; `readonly` is shallow, as TypeScript's is, so
`p.pos.x = 1.` on a `readonly pos` writes into what the field holds and stands.

A `readonly` field of an interface or of a type alias has no constructor to assign it, so every write to
it is TS8005: `Cannot assign to "t.r" — "r" is readonly, and an interface has no constructor that may
assign it.`, or `… and an object type has no constructor that may assign it.` for a type alias. That holds for `=`, a compound assignment, `||=`, `&&=` and `??=`, and the editor shows no
TS2540 beside it. A class field gives the sentence that names the constructor, for the same operators.

Field initializers run in TypeScript's order (Rule 8.14): a base's in its constructor, then, when
`super(...)` returns, the derived class's parameter properties and its own initializers, then the
rest of its body. So `class B extends A { limit = 5. }` builds a `B` whose `limit` is 5 whatever
`A` starts it at, and an initializer that reads `this.limit` reads what `A`'s constructor left.
A class that inherits its constructor runs its own initializers when that body returns. Until
this, every initializer ran before the constructor's body, and a derived class's one for an
inherited field was dropped, so that `B`'s `limit` was `A`'s.

An abstract intermediate class forwards its inherited constructor when a derived `super(...)`
calls it. Arguments, defaults and field initializers follow the same order as concrete inheritance.

### A chain of calls on one object

A method whose every `return` is `return this` hands back its own object, so TypeScript runs the
next call of a chain on the same one: `b.sized(2.).tinted(red)` sizes `b` and tints it (Rule
8.10). The reference is how the method changed the object, so the return is a value like any
other, and the call does not need to hand the object back. So where a chain is
the whole of a statement, of a declaration's initializer or of a `return`, each call but the last
runs as a statement of its own, in source order, on the object the chain starts from, and the
last runs in the statement, on that object too. The object is found once, before the first call,
as TypeScript finds it: `slots[cursor].claim(1.).tag(2.)` reads `cursor` into a `let` first, so
`tag` tags the slot `claim` claimed even when `claim` moves `cursor`. A chain that starts at `new`
puts what `new` built in a temporary, `_chain`, and that temporary is the object the chain changes.

```ts
"use typeshade";
class Brush {
  size: f32 = 1.;
  tint: vec3 = vec3(1.);
  sized(s: f32): Brush {
    this.size = s;
    return this;
  }
  tinted(c: vec3): Brush {
    this.tint = c;
    return this;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let b = new Brush();
  b.sized(uv.x).tinted(vec3(uv, 0.5));
  const c = new Brush().sized(2.).tinted(vec3(1., 0., 0.));
  return vec4(b.tint * b.size + c.tint, 1.);
}
```

```wgsl
fn Brush_sized(self_: ptr<function, Brush>, s: f32) -> Brush {
  (*self_).size = s;
  return (*self_);
}
fn fs(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
  var b: Brush = Brush_new();
  Brush_sized(&b, uv.x);
  Brush_tinted(&b, vec3<f32>(uv, 0.5));
  var _chain: Brush = Brush_new();
  Brush_sized(&_chain, 2.0);
  let c = Brush_tinted(&_chain, vec3<f32>(1.0, 0.0, 0.0));
  ...
}
```

A method that returns `this`, inherited by a class that extends the one that wrote it, returns
the derived object, as it does at run time in TypeScript, so a chain through inherited setters
keeps its type. Inside a larger expression the copy is all there is. A call on it that only reads
is right as it is, `1. + v.setX(1.).len()`; one that would change it is refused (TS8035), since the
change would land on the copy and be dropped where TypeScript changes `v`: make the chain a
statement of its own, or call each method on `v`.

### `super` on an accessor, and on a method that changes its object

`super.value` in an override reads through the base's getter, and `super.value = v` writes
through its setter, on this body's object (Rule 8.11); a compound assignment, `++` and `--` go
through both. The base's half is lowered once more for the derived class,
`Clamped_super_Counter_set_value`, as the base's body of a method already was for `super.m()`
(T5, [#92](https://github.com/typeshade/typeshade/issues/92)). A base's body that writes its object,
called through `super`, takes it by reference as any method that writes it does (Rule 8.10), and
the override hands on its own reference.

```ts
"use typeshade";
class Counter {
  n: f32 = 0.;
  get value(): f32 {
    return this.n;
  }
  set value(v: f32) {
    this.n = v;
  }
  bump(): void {
    this.n += 1.;
  }
}

class Clamped extends Counter {
  set value(v: f32) {
    super.value = min(v, 10.);
  }
  get value(): f32 {
    return super.value;
  }
  bump(): void {
    super.bump();
    this.value = this.value;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let c = new Clamped();
  c.value = 9.5 + uv.x;
  c.bump();
  return vec4(c.value / 10., 0., 0., 1.);
}
```

```wgsl
fn Clamped_set_value(self_: ptr<function, Clamped>, v: f32) {
  Clamped_super_Counter_set_value(self_, min(v, 10.0));
}
fn Clamped_bump(self_: ptr<function, Clamped>) {
  Clamped_super_Counter_bump(self_);
  Clamped_set_value(self_, Clamped_get_value((*self_)));
}
fn Clamped_super_Counter_bump(self_: ptr<function, Clamped>) {
  (*self_).n += 1.0;
}
```

Refused, with the fix (TS8035): `super.x` where the class above declares only the other half of
`x`, `super.x` naming a field (a field is the object's own, which `super` does not reach, as
TypeScript's TS2855 says; write `this.x`), and a `super.x` nothing above declares.

### `private` and `protected`

`private` and `protected` are enforced (Rule 8.15), as TypeScript's checker enforces them in the
editor and as `#x` is here (Rule 8.12). A `private` member may be named only in the body of the
class that declares it; a `protected` one in that body and in the bodies of the classes that
extend it, on an object of the naming body's own class or of one that extends it (TypeScript's
TS2446). Neither changes what is emitted: `balance` is the struct member `balance`, and
`deposit` the function `Account_deposit`.

```ts
"use typeshade";
class Account {
  private balance: f32 = 0.;
  protected limit: f32 = 100.;
  deposit(v: f32): void {
    this.balance = min(this.balance + v, this.limit);
  }
  get total(): f32 {
    return this.balance;
  }
}

class Premium extends Account {
  raise(): void {
    this.limit *= 2.;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let p = new Premium();
  p.raise();
  p.deposit(150. * uv.x);
  return vec4(p.total / 200., 0., 0., 1.);
}
```

A name is checked against the declaration the class whose body holds it sees, as TypeScript
checks it: `this.weight()` in an `abstract` class that declares `protected abstract weight()` is
that class's own call, even in the body a class that overrides `weight` inherits. A field a
derived class declares again without a modifier is public, as TypeScript allows.

Refused (TS8035), each with the member to reach it through: `p.balance` outside `Account`
(`"Account.balance" is private, so only the body of "Account" may name it. Reach it through a
public member of "Account".`), `p.limit` outside the chain, and, in a `Premium` body, `a.limit`
on an `Account` that is not a `Premium`. An object literal cannot build such a class (TS8010;
build it with `new`), and a spread and a destructuring pattern leave its `private` and
`protected` fields out, as TypeScript's do.

---

**A class whose members are all static is a namespace of functions** (roadmap 0.3 item T3,
[#92](https://github.com/typeshade/typeshade/issues/92)). The utility class needs no fields,
and WGSL has no empty struct, so it carries none:

```ts
class Util {
  static half(x: f32): f32 {
    return x * 0.5;
  }
  static quarter(x: f32): f32 {
    return Util.half(Util.half(x));
  }
}
```

emits `fn Util_half` and `fn Util_quarter` and no `struct Util` when no value of the class is
used. `new Util()` or an instance type position also makes its empty value available. An
instance member on a fieldless class uses the same receiver convention as any other class.

**A static field is the module constant `Cls_Field`.** `class K { static N: i32 = 4 }` emits
`const K_N: i32 = 4;`, and `K.N` reads it. It follows the rules §12 already states, so it may
name a constant declared earlier and may bound a `for` loop, and it takes the same types a
top-level const does. A static field with no initializer is refused: it is a constant, and a
constant has a value. Reading a name the class does not declare says so, and a static function
named without a call is a function value, as a method read as a value is (change 0162).

**A static field the program writes is a module variable** (Rule 8.13). `Stats.hits += 1`
anywhere in the program, in a file it imports too (§68), or `this.hits += 1` in a static member,
makes `hits` the per-invocation variable a top-level `let` is (§24), `var<private> Stats_hits`,
and every read of it reads the variable. Its initializer is a constant by §24's measure. A
`readonly` static is never written, and a write to one is TS8005.

```ts
"use typeshade";
class Stats {
  static hits = 0.;
  static readonly WEIGHT = 0.5;
  static record(v: f32): void {
    this.hits += v * this.WEIGHT;
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  Stats.record(uv.x);
  Stats.record(uv.y);
  return vec4(Stats.hits, 0., 0., 1.);
}
```

### Statics through a class that extends, `new this()`, and `super` in a static member

A class inherits its base's statics, as TypeScript's constructors do (Rule 8.13): `Big.SCALE` is
`Big`'s own when `Big` declares one and `Shape`'s when it does not, and `Big.unit()` calls the
`unit` that `Shape` declares. In TypeScript `this` in a static member is the class the call
names, so `Big.unit()` runs `Shape`'s body with `this` as `Big`: `new this()` builds a `Big`, and
`this.SCALE` reads `Big.SCALE`. Here that body is lowered once more for `Big`, as `Big_unit`, with
`this` bound to `Big`. A static that returns the class the call names, the object TypeScript
returns at run time, says so as TypeScript does, with a `this` parameter whose construct signature
returns a type parameter of the method: `static unit<C extends Shape>(this: { new (): C; SCALE:
f32 }): C`. The parameter is a type, not a value anything passes, and it is what makes `Big.unit()`
a `Big` in the editor as well as here. `super.describe()` in a static member runs the static the
class above declares, with `this` still the class the call names.

```ts
"use typeshade";
class Shape {
  size: f32 = 1.;
  static SCALE = 1.;
  static unit<C extends Shape>(this: { new (): C; SCALE: f32 }): C {
    let s = new this();
    s.size = this.SCALE;
    return s;
  }
  static describe(): f32 {
    return this.SCALE;
  }
}

class Big extends Shape {
  static SCALE = 4.;
  static describe(): f32 {
    return super.describe() * 10.;
  }
}

@fragment
export function fs(): vec4 {
  const a = Shape.unit();
  const b = Big.unit();
  return vec4(a.size, b.size, Big.describe(), 1.);
}
```

```wgsl
fn Big_describe() -> f32 {
  return (Big_super_Shape_describe() * 10.0);
}
fn Big_unit() -> Big {
  var s: Big = Big_new();
  s.size = Big_SCALE;
  return s;
}
fn Big_super_Shape_describe() -> f32 {
  return Big_SCALE;
}
```

`this` in a static member was the class that wrote the member until this, so `Big.unit()` built a
`Shape` and read `Shape.SCALE`, which is not what TypeScript computes. Written `static unit():
Shape`, the same body returns a `Big` here and a `Shape` to the editor, which reads the return type
as written (Rule 12.7). Where a class inherits it, that spelling is refused with the one to write
(proposal 0020):

```
"Shape.unit" builds its value with "new this()", so "Big.unit()" returns a Big, but it is declared
to return a Shape, which is the type the editor gives the call. Declare the class the call names:
static unit<C extends Shape>(this: { new (): C; SCALE: f32 }): C
```

A static no class inherits keeps its written return type, since its caller is always its own
class. A class of statics alone
keeps its base too: over a class with fields it has those fields, so it is a struct and `new`
builds one, and over another class of statics alone it is a namespace that inherits them.

A write to a static through a class that does not declare it, `Big.count += 1.` for a `count`
only `Shape` declares, would give `Big` a field of its own in TypeScript, which one module
variable cannot be; it is TS8005 with the fix, `Shape.count += 1.`. The same write through
`this`, in a `Shape` static that `Big.f()` runs, is refused where such a call is written and
nowhere if nothing makes one; so is `this.#k` there, since a private static lives on `Shape` alone
and TypeScript throws when `Big` reaches it (TS8035, with the fix `Shape.#k`). `super.K = v` in a
static member writes `this.K` in TypeScript, not the field the class above declares, and is
refused with both spellings to choose from. `new this()` outside a static member is TS8035:
`this` there is an object, not a class.

A write INTO a static a base declares is another matter: `Big.origin.y = 5.`, or a method that
changes `Big.origin`, changes the one object `Shape` and `Big` both read, in TypeScript and here.
The statics of a generic base are its class's, one for every instance, so `FPair.K` over
`class FPair extends Pair<f32>` reads `Pair.K`. And what holds for a static holds for every body a
class inherits (Rule 8.9): an instance method whose body calls `weigh(this)` with `weigh` taking
the base fails for the derived class alone when the receiver escapes the read-only base-view proof, and it
is refused when something calls it on a derived object, and not at all while nothing does.

### A method that changes an object its object holds, and a `const` object

A field of `this` is part of `this`. So a method that calls a changing method on one,
`this.hull.step(dt)`, changes its own object too, whichever class declares `step`, and takes it by
reference as any changing method does (Rule 8.10). The same holds for an element,
`this.parts[i].step(dt)`, for a getter that writes its object, and at any depth: which methods
change their object is worked out for every class of the file at once, so a class may hold one
declared after it. Until this, `drift` below was TS8035, `"Ship.drift" reads its object only, so
it cannot write "this" (§26).`

```ts
"use typeshade";
class Body {
  pos: vec2 = vec2(0.);
  vel: vec2 = vec2(1., 0.5);
  step(dt: f32): void {
    this.pos += this.vel * dt;
  }
}

class Ship {
  hull: Body = new Body();
  drift(dt: f32): vec2 {
    this.hull.step(dt);
    return this.hull.pos;
  }
}

@fragment
export function fs(): vec4 {
  const ship = new Ship();
  const at = ship.drift(0.5);
  return vec4(at, ship.hull.pos.x, 1.);
}
```

```wgsl
fn Ship_drift(self_: ptr<function, Ship>, dt: f32) -> vec2<f32> {
  Body_step(&(*self_).hull, dt);
  return (*self_).hull.pos;
}
fn fs() -> @location(0) vec4<f32> {
  var ship: Ship = Ship_new();
  let at = Ship_drift(&ship, 0.5);
  return vec4<f32>(at, ship.hull.pos.x, 1.0);
}
```

`const ship = new Ship()` is how TypeScript writes that: a `const` fixes the name and not the
object, so a method may change what it holds (Rule 6.10). Nothing else holds the object `new`
built, so the local is that object, and the declaration is a `var` from the first write through
it; a `const` nothing writes through stays WGSL's `let`. An object literal, an array literal and a
type's constructor build a value of their own too, so `const v = vec3(0.); v.x = 1.` is a write to
`v`. A `const` that names a place is a second name of it (change 0142):
`let a = new V(); const b = a; b.bump()` writes `a`, as in JavaScript, and
`const b = h.v; b.bump()` writes the field `h.v`. A `const` that takes the result of a function
call is the one case left: the result may be an object that has a name, and the compiler cannot
say which. Where the function writes an object after the declaration, the declaration is
`TS8099` (rule 4 of §70), and the message names the remedy:

```
TS8099 "c" would name an object that "pickV(a, b)" gives back, which may already have a name,
       and the function writes an object after that. One object under two names is not
       supported yet (change 0142, stage 2). Read what you need from the call first, or write
       through the name that holds the object.
```

A write through that `const`, `c.bump()`, adds no second message. Where the program never writes
an object of that type, the declaration is accepted as a copy (rule 6 of §70).

Until this, every write through a `const` was refused, with `let` as the fix: `"Ship.drift"
changes its object, and "ship" is declared with const; declare it with let.`

A struct is an object here (change 0142), so `const w = v` and `let w = v` name the object `v`
holds, as in TypeScript. A write through one name is seen through the other:
`const v = new V(); const w = v; v.bump(); w.x` is 1 here and in TypeScript. A statement that
stores the object under a second name and is followed by a use of it is `TS8099` where the
compiler cannot keep the identity yet (§70).

### A field that holds a function

`focus = (d: f32): f32 => d * this.gain` is how TypeScript code often writes a method, to keep
`this` bound. Such a field is the method it is written as (Rule 8.16): the function's
parameters, return type and body are the method's, an expression body is what it returns, and
`this` is the object, as in TypeScript. `lens.focus(x)` is `Lens_focus(lens, x)`. A `function`
expression is taken the same way, its `this` parameter dropped.

A field that holds a function is also a function value (change 0162). Read as a value, `lens.focus`
may be held in a variable, chosen with `?:`, stored, returned and handed to a parameter of function
type, as §14 says of any function value. It holds its object, as a method value does (Rule 8.10).
A call of a held value is a switch on its tag.

The program may assign another function to such a field, `lens.curve = cube`, when the field
writes its function type (`curve: (x: f32) => f32 = (x) => x * x`) and its function does not read
`this` (change 0162). The field then stores a function value, and so does each field of that name
in the classes above and below. Any other such assignment is refused (TS8018).

```ts
"use typeshade";
class Lens {
  gain: f32 = 2.;
  focus = (d: f32): f32 => d * this.gain;
  blur = (d: f32): f32 => {
    const k = this.focus(d);
    return k / (1. + k);
  };
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const lens = new Lens();
  return vec4(lens.focus(uv.x), lens.blur(uv.y), 0., 1.);
}
```

```wgsl
fn Lens_focus(self_: Lens, d: f32) -> f32 {
  return (d * self_.gain);
}
fn Lens_blur(self_: Lens, d: f32) -> f32 {
  let k = Lens_focus(self_, d);
  return (k / (1.0 + k));
}
```

With no return type written, it returns what its body does (Rule 8.19, §14): `focus = (d: f32) =>
d * this.gain` is the same method, and an expression body that is an assignment, `hit = (d: f32)
=> this.hp -= d`, runs as a statement.

Refused, with the fix: a static field that holds a function, since an arrow there binds `this` to
the class that declares it where a static method binds the class a call names (Rule 8.13), so it
is written as the static method; type parameters; and an `async` or generator function. Until
this, every such field was `A field holding a function is a method: write "focus(...) { ... }".`

A class that extends keeps the kind each member has above it, as TypeScript requires: a field
that holds a function may stand where a method was, and a method may not stand where such a field
was (TS2425); a method, an accessor and a field of a shader type may not stand in for one another
either. Those that did not involve a function field compiled before, to the derived class's member
where TypeScript's object holds the base's. Each is TS8035 now, naming both members. `super.f` on a
field that holds a function is refused as TypeScript refuses it (TS2855), since a field is the
object's own. An accessor over an abstract field is refused too, although TypeScript takes it: the
abstract field is a member of every struct below the class that declares it, so a body that class
wrote would read the member and never the accessor, 0 where TypeScript computes the getter's value.
The fix is named, `abstract get f(): f32`, which means the same and reaches the accessor.

### A method that takes a function

A method, a static method, a constructor and a field that holds a function take a function as a
function of the file does (Rule 8.18, §14): each is compiled once for each set of functions its
calls hand it, and in each copy a call of the parameter calls the function handed over. The
copy takes what the functions handed over capture, then its object, then the rest.

```ts
"use typeshade";
class Swarm {
  total: f32 = 0.;
  each(f: (i: i32) => void) {
    for (let i = 0; i < 4; i++) f(i);
  }
  sum(k: f32) {
    this.each((i) => {
      this.total += f32(i) * k;
    });
  }
  static twice(f: (x: f32) => f32, x: f32) {
    return f(f(x));
  }
}

@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let s = new Swarm();
  s.sum(uv.x);
  let n = 0.;
  s.each((i) => {
    n += f32(i);
  });
  return vec4(s.total, n, Swarm.twice((x) => x * 0.5, uv.y), 1.);
}
```

```wgsl
fn Swarm_each_Swarm_sum_f(k: f32, self_: ptr<function, Swarm>) { … }
fn Swarm_each_fs_f(n: ptr<function, f32>, self_: Swarm) { … }
fn Swarm_twice_fs_f_1(x: f32) -> f32 { … }
```

`each` writes nothing of its own object, and the arrow function in `sum` writes `this.total`. In
TypeScript that is one object, so the copy of `each` takes its object by reference and hands the
same reference to the arrow function (Rule 8.10): what `each` reads is what the function wrote.
The same holds for a local named as the object, `g.each(() => { g.n += k; })`. The call through
`super`, `super.each(f)`, runs the base's copy on this body's object, and a method a class
inherits is copied for the class that calls it.

Refused, with the fix: a function handed to a call on a field or an element of a variable that
the function reaches, when either may write it (`this.inner.each((i) => { this.total += 1.; })`),
since the call would take two references into one variable, which WGSL refuses where either is
written: call it on a copy in a let, and assign the copy back if the call changes it. A setter
takes no function (§14).

### An interface with methods is a contract

An interface that declares a method says what a class supplies. `implements Shape` and a type
parameter's constraint, `<T extends Shape>`, are how TypeScript uses one, and both compile: a call
on a `T` reaches the method of the class the call binds, one function for each class, which is
the static dispatch of Rule 8.9. A value of type `Shape` itself holds a tag, the number of the
class it is, and a call on it is a branch on the tag to the method of that class (Rule 6.9, change
0166). `<T extends Shape>` stays as the form that needs no tag. An interface of fields alone is a
struct, as it was.

```ts
"use typeshade";
interface Shape {
  area(): f32;
}

class Square implements Shape {
  side: f32 = 2.;
  area(): f32 {
    return this.side * this.side;
  }
}

class Disc implements Shape {
  r: f32 = 1.;
  area(): f32 {
    return 3.14159 * this.r * this.r;
  }
}

function total<T extends Shape>(a: T, b: T): f32 {
  return a.area() + b.area();
}

@fragment
export function fs(): vec4 {
  return vec4(total(new Square(), new Square()), total(new Disc(), new Disc()), 0., 1.);
}
```

```wgsl
fn total_Square(a: Square, b: Square) -> f32 {
  return (Square_area(a) + Square_area(b));
}
fn total_Disc(a: Disc, b: Disc) -> f32 {
  return (Disc_area(a) + Disc_area(b));
}
```

Until this, the constraint was TS8010, `Data type "Shape" cannot have methods.`, and a value of the
interface's type said so again at each use.

### A call cycle through methods

`this.g(n)` names no function in its text, so a check that read only the written calls could not
follow a call on a value. The compiler reads the calls each body lowers to, a method call, a getter,
a setter and `new` included, and lowers a cycle through them as it lowers any other (Rule 8.4): a
loop over an explicit stack. A cycle through a setter, or through any function that writes a
parameter, is `TS8031` and not supported yet:

```
TS8031  "N.v" is in a call cycle that writes "this". This is not supported yet (change 0163).
```

A body a class inherits is lowered once more for that class, and each instance of a generic
function is lowered once.

### `namespace`

A namespace is a named group of functions and constants, and the module holds both, so the
members flatten to `Ns_member`, the joining a method and a static field already take (roadmap
0.3 item T4, [#92](https://github.com/typeshade/typeshade/issues/92)):

```ts
namespace Palette {
  export const WARM: vec3 = vec3(0.9, 0.5, 0.1);
  export function tint(c: vec3): vec3 {
    return c * WARM;
  }
}
```

emits `const Palette_WARM` and `fn Palette_tint`. Nesting flattens too, in both spellings:
`namespace A { export namespace B { ... } }` and `namespace A.B { ... }` both give `A_B_member`.

A namespace holds a class too, under the same flattening (#107):

```ts
namespace Scene {
  export class Camera {
    pos: vec3;
    zoom: f32;
  }
}
declare const cam: uniform<Scene.Camera>;
```

emits `struct Scene_Camera`, and everything named after a struct follows: a method is
`Scene_Camera_at`, the constructor `Scene_Camera_new`, and `new Scene.Camera(...)` calls it,
whether the class writes a constructor or not. Inside the namespace's own bodies the short name
works, `new Camera(...)`, and a nested namespace nests the name, `A_B_Inner`. What a `new` is
refused for names the class as written, `Scene.Camera`, never the emitted `Scene_Camera`.

A `new` and a type annotation read the short name where TypeScript does: inside the namespace,
the class its own block declares, or one another of its blocks exports, comes first, ahead of a
top-level class of the same name, so `const p: P = new P()` there is `N.P` on both sides. A
class another block does not export is not merged into this one, as TypeScript merges only what
a block exports. A top-level `new Camera()` is
an unknown name. Outside every namespace that declares it, a type annotation still reads the
short name, which is more than TypeScript's lexical rule allows: the editor answers a top-level
`c: Camera` with TS2304 and the compiler takes it, a Rule 12.7 divergence. There a top-level
declaration of the same name wins, which is what TypeScript does outside the namespace (write
`N.P` for the other one), and a short name two namespaces both declare says which ones and asks
for the one you mean.

An enum, a type alias, an interface and a variable inside a namespace keep their refusal: each
is collected by a route that has no declaration site to flatten from, which is its own step.

A name inside a namespace body is looked up the way TypeScript looks it up: the body first, then
the namespace and each one around it, then the file. So `WARM` above is `Palette.WARM`, a local
of the same name shadows it, a member namespace may be written by its short name inside its
parent (`B.two()` inside `A`), and a top-level function is reachable from inside.

A call written through a dotted name is read as a call (§4), so `A.f()` calling
itself is a cycle that Rule 8.4 accepts.

A namespace holds functions, constants, classes and namespaces. An enum, a type or a variable
inside one is refused and told to be declared at the top level of the file, because each already
has a home there and a second spelling would be a second thing. A statement that declares
nothing, an `if`, a loop or a block, is named by its keyword and told to move into a function,
since the top level of the file refuses it too; a `try`, a `throw` and a `for…in` keep the one
refusal they have anywhere (TS8013). A statement refused whole is that one sentence: what it
holds adds nothing. A `declare namespace` has no members to emit.

## 27. Boolean vectors

A comparison of two vectors is componentwise and yields a vector of bools: `vec2b`, `vec3b`,
`vec4b`, WGSL's `vec2<bool>` and GLSL's `bvec2`. Roadmap 0.2 item 7. Before this, `a < b` on
two vectors compiled with no diagnostic as a scalar bool, which emitted `bool m = (a < b);` on
GLSL ES 3.00 (not a program) and read as one scalar on the oracle; the same source now means
what WGSL says it means on every target and on the CPU.

```ts
"use typeshade";
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  const a = vec3(uv, 0.5);
  const b = vec3(0.5, 0.5, 0.5);
  const m = a < b;                       // vec3b
  const c = select(a, b, m);             // per component: b where m is true, a elsewhere
  if (all(m)) {
    return vec4(1., 0., 0., 1.);
  }
  return vec4(c, f32(any(!m)));
}
```

```wgsl
let m = (a < b);
let c = select(a, b, m);
if (all(m)) { ... }
return vec4<f32>(c, f32(any((m == vec3<bool>(false, false, false)))));
```

```glsl
bvec3 m = lessThan(a, b);
vec3 c = mix(a, b, m);
if (all(m)) { ... }
_ret = vec4(c, float(any(equal(m, bvec3(false, false, false)))));
```

- **Comparisons.** `<`, `<=`, `>`, `>=`, `===` and `!==` on two vectors of one type yield a
  vector of bools of that size. WGSL spells them as operators; GLSL ES 3.00 has no operator
  form for a vector comparison, so the writer spells `lessThan`, `lessThanEqual`,
  `greaterThan`, `greaterThanEqual`, `equal` and `notEqual`. `===` and `!==` on f32 vectors
  round to f32 first on the CPU, as the scalar form does (X-GIS #13). An ordering (`<`, `<=`,
  `>`, `>=`) on two bool vectors is TS8003 with the fix: `===`/`!==`, or `any`/`all`.
- **`any(m)` and `all(m)`** reduce a vector of bools to one bool, the same builtins on both
  targets. A scalar bool passes through. The array folds `any(xs, pred)` and `all(xs, pred)` were
  removed (change 0112): a second argument is `TS8019` with the fix, `any expects 1 argument, got 2;
  the array fold was removed: write xs.some(p).`, and `xs.every(p)` for `all` (§63). A numeric
  vector is TS8003, and an array is TS8003 with the same fix. The callback of `xs.some(p)` is any
  function value (Rule 8.18, §14): a function the file declares, a local one included, which hands
  each call what it captures (Rule 8.17), an arrow function written in the call, or a function held
  in a variable, a field or an element.
- **`select(f, t, m)`** with a vector-of-bools condition picks per component, and the arms are
  vectors of the mask's size (TS8003 otherwise). The three arguments are evaluated in the order `f`,
  `t`, `m` (Rule 7.9). WGSL's `select` takes the mask as is; GLSL ES
  3.00 spells `mix(f, t, m)` for float vectors and a componentwise ternary through the vector's
  constructor for integer and bool ones, since its `mix` with a `bvec` selector exists for
  floats alone.
- **`!m`** flips every component: lowered as the compare with a vector of falses that the
  scalar `!` already is, `m == vec3<bool>(false, false, false)` on WGSL and `equal(m, bvec3(...))`
  on GLSL.
- **`vec2b(...)`, `vec3b(...)`, `vec4b(...)`** construct one from bools, a smaller bool vector
  and bools, one bool broadcast, or a numeric vector of the same size (nonzero is true). A
  component reads as a bool: `m.x`, `m.xy`.
- **Not vectors of bools:** `&&` and `||` stay scalar (TS8003), as on both targets; combine
  masks with `all`, `any` or a `select`. A bool vector has no arithmetic and no negation:
  `a + b`, `a ^ b` and `-a` are TS8003, and the sentence names `vec3u(a)`, `a !== b` or `!a`
  (Rule 7.1). It is not host-shareable either, so a binding cannot hold one, as a struct field,
  a runtime array's element or the binding's whole type: `uniform<vec3b>` is TS8051,
  `"u" is a vec3b; a uniform binding holds no bool, alone or in a vector (WGSL's host-shareable rule). Use vec3u.`
  (§51). A workgroup variable, a module `let` and a local hold one as before.

**On the CPU.** The oracle, the CPU codegen and the debug stepper share one comparison and one
per-component pick (`compareValues`, `selectComponents` in `cpu-runtime.ts`), so a vector of
bools is an array of booleans on all three and the differential tests hold them to one answer.

**In the editor.** TypeScript types `a < b` as a plain `boolean`, whatever the operands, so the
ambient lib takes a `bool` where it takes a bool vector (`any`, `all`, `select`'s condition) and
the compiler decides. `vec3b` and its siblings are types and constructors there too; a component
of a comparison's result is one thing the editor cannot type, so a mask read per component is
built with the constructor, `vec3b(uv.x > 0.5, uv.x > 0.5, uv.y > 0.5)`, as the `bool-select`
example does.

### `extends`, `abstract` and `implements`

A derived struct is its base's layout with more on the end, and a method is inherited by being
lowered again (roadmap 0.3 item T5,
[#92](https://github.com/typeshade/typeshade/issues/92)). Until this item every `extends` was
refused: "A TypeShade struct is exactly the members written here, so the inherited ones would be
dropped; write them out."

```ts
abstract class Shape {
  center: vec2;
  constructor(center: vec2) {
    this.center = center;
  }
  abstract sdf(p: vec2): f32;
  coverage(p: vec2): f32 {
    return 1. - smoothstep(0., 0.02, this.sdf(p));
  }
}
class Circle extends Shape {
  radius: f32;
  constructor(center: vec2, radius: f32) {
    super(center);
    this.radius = radius;
  }
  sdf(p: vec2): f32 {
    const d: vec2 = p - this.center;
    return length(d) - this.radius;
  }
}
```

**Fields.** The base's come first, then the derived class's own, through a chain of any depth
and across both spellings: a class may extend a class or an interface, and an interface may
extend several. `implements` carries no layout and is left alone, as it always was. A field the
derived class redeclares with the base's type is the same field and keeps its place, which is
TypeScript's rule; one that redeclares it with a different type is refused, since a struct has
one layout and two use sites would disagree about it.

**Methods.** WGSL has no vtable, so dispatch is static and a class inherits a method by lowering
the BASE's body again with `this` typed as itself. The emit above carries `Circle_coverage` and
`Square_coverage`, each calling that class's own `sdf`, and no `Shape_coverage` at all. That is
also why an inherited body calls an override, exactly as it does in TypeScript. A static
function and a field initializer come down the same way, and a derived class with no constructor
of its own uses the nearest one above it.

**Read-only base views.** A derived class value may be assigned, returned or passed where its
base is declared when the compiler proves the view read-only and dispatch-equivalent. A material
class that adds fields and methods without overriding its base's read methods is one such case.
The conversion projects inherited fields through a helper that evaluates its input once.
Annotated locals, assignments, arguments, returns, field initializers and contextual object and
array elements all use this conversion.

The proof rejects direct or indirect overrides, differing accessors, receiver writes and a
receiver returned or escaped by a method. It also checks projected-field writes across the
compiled source, resolving receiver declarations rather than their spelling: a later source or
alias mutation cannot silently leave the base view holding an earlier copy. This is a conservative
proof, so unknown receivers or writes it cannot prove harmless remain refused. General runtime
polymorphism is not implemented by this conversion; a GPU backend can implement it with a
retained concrete tag and generated branches. An unsafe or unproved view says:

```
"Derived" extends "Base", and a name typed as the base cannot hold a derived value here
without a proven read-only, dispatch-equivalent base view. Keep "Derived" as the type to
preserve its methods and receiver writes.
```

Concrete receivers retain their class-specific bodies. A proved base view has the same base
behavior as that concrete receiver, so its emitted call preserves the TypeScript result.

**`abstract`.** An abstract class is a base and never a value: its struct is emitted so a
derived one can be described in terms of it, its methods reach each concrete class through
inheritance rather than becoming functions of its own, and a constructor it declares is emitted
because a derived `super(...)` calls it. An `abstract` member declares no body and contributes
nothing. One written with a body or an initializer is refused where it is written, once, as
TypeScript refuses it (TS1245, TS1267): on the class that declares it, whatever it is
instantiated with and whether or not anything extends it, or on the mixin whose class
expression writes it, whether or not a class applies the mixin or writes the member over it. So
is an abstract method or accessor in a class that is not abstract, a mixin's class expression
among them (TS1244), and an abstract overload signature of a method whose body is not
(TS2512). A class that is not abstract and leaves an abstract method or accessor unimplemented
is refused on that class, whether or not anything calls the member (TS2515); a method one of
whose declarations in the class that declares it has a body is implemented. An abstract field
is a member of every struct below the class that declares it, so a class that does not declare
it again compiles, where TypeScript refuses it (TS2515). None of these sentences says why a
class has no field, so a class with none is told that too. Until proposal 0008 an abstract
member with a body was said of each class that inherited it, and one left unimplemented only at
a call, as `"D" has no method "m"`.

**`super`.** Both forms work. `super(a, b)` in a constructor calls the base's constructor and
copies its fields into the object being built, which is what a flat struct makes of it:

```wgsl
let _sup = Shape_new(center);
self_.center = _sup.center;
```

A bare `super()` where nothing above declares a constructor has nothing to run and emits
nothing. `super.sdf(p)` in an overriding method runs the base's body on this object, emitted
against this class as `Ring_super_Circle_sdf`. The base is named as well as the class, so a body
re-lowered two steps down still counts its own `super` from where it was written, and a chain of
three terminates.

**Refused, each with the reason.** A base this file does not declare as a struct; a cycle, named
through its chain; a field that changes type on the way down; and a generic base, which is one
declaration per argument set and belongs with generics. A base that is a CALL is the mixin
pattern, and §29 runs it.

## 28. What TypeScript writes that the GPU has no word for

The class conversion in §26 accepts proved read-only base views. It does not add runtime type
tags, downcasts or general dispatch through base-typed values.

A fieldless class has a value even though the GPU requires a nonempty struct. The compiler
supplies that internal representation; source code and host values keep the empty shape (§26).

Roadmap 0.3 item T10. Five shapes were "TS8099 Unsupported expression" or "TS8002 Unsupported
type syntax", each followed by two or three more diagnostics about the same one mistake. The
rule applied to them is the one the rest of this document is written to: the constraint has to
be the target's. Three of the five turned out not to be constraints at all.

**A tuple is a list of a length the type fixes, which is what `array<T, N>` is.** `[f32, f32]`
IS `array<f32, 2>`, the same type written the way a TypeScript developer writes a pair, named
elements included. Both targets take it wherever the array goes, a return included: WGSL writes
`fn bounds() -> array<f32, 2>` and GLSL ES 3.00 writes `float[2] bounds()`, which ESSL 300 has
and ESSL 100 did not. `examples/gallery/tuple-and-brand/tuple-and-brand.shade.ts` is the gate's evidence for the pair.

```ts
function bounds(scale: f32): [near: f32, far: f32] {
  return [0.05 * scale, 8. * scale];
}
function mid(span: [f32, f32]): f32 {
  return (span[0] + span[1]) * 0.5;
}
const depth = mid([0.05, 8.]);           // a list, in a position that declares the type
```

A list now takes its type from any position that declares one, not from a `const` alone: a
return, an argument, a struct field. An unannotated `const` or `let` takes it from the list's
elements (§18, change 0114). A tuple is the short sized spelling for a small length: `[f32, f32,
f32]` is `array<f32, 3>`, and `array<T, N>` is the spelling for a length such as 256.

**A union whose members all name one type names it too.** `0 | 1 | 2` is an `i32`, for the
reason an enum member is one; `0.5 | 1.5` is an `f32`; `true | false` is a `bool`; `Meters |
f32` where `Meters` is an alias of `f32` is an `f32`.

**A union of string literals is a key type** (change 0081, §75). `'lo' | 'hi'` is a closed set
of names, and the GPU holds a value of it as a `u32` id.

**A union with `undefined` is an optional value** (change 0088, §76). `f32 | undefined` is an
`f32` that may be absent: the compiler carries the value and a `bool` that says whether it is
there, follows TypeScript's narrowing, and refuses a read that nothing narrowed. It may be a
local, a parameter, a function's result, an optional parameter `x?: T` and, in function scope,
a struct field or an array element (change 0093); the positions it may not be are the row
below.

**A brand is erased.** `f32 & { readonly [m]: 'm' }` with `declare const m: unique symbol` is
TypeScript's nominal-typing idiom: the brand exists so that only a `Meters` may be passed, and
carries no data. The parameter is an `f32`, the `declare` reaches no binding, and the emitted
code never hears about it. `{ readonly __brand: 'm' }` is the same idiom and is erased the same
way. `tsc` is what enforces the distinction, which is where it belongs.

**Refused, each in one sentence naming the reason and what to write instead.**

| Written | Why there is nothing for it to be |
| --- | --- |
| `string`, `'lo' \| 1` | a string has no GPU representation. A union of string literals alone, `'lo' \| 'hi'`, is a key type, whose values the GPU holds as ids (§75). A string literal written as an argument of `console.log` is a label, which the host keeps (§66). |
| `null` alone as a type | An absent-only type has no payload. Write `T \| null` (§76, Rule 7.10). |
| `f32 \| undefined` as an enum member or a `Map` or `Record` value, or in a struct or an array that reaches a binding, a module variable, a module constant, an override, an entry point's parameter or result, or a kernel function's parameter or result | an optional value is a local, a parameter, a function's result, and in function scope a struct field or an array element (§76, change 0093), and this position cannot carry its flag: WGSL forbids a `bool` in host-shareable memory, a field or an element in a binding would change a layout `reflect()` reports, and an entry's IO has no `bool` form. The sentence names the field or the element that holds it (`"U" holds "w: f32 \| undefined", …; a binding may not.`). Carry a u32 flag beside the value. |
| `[f32, vec3]` | a list of several types is a struct. Declare one with a field per element. |
| `[f32, ...f32[]]` | every array outside storage has a length known at compile time. |
| `symbol` | a symbol is a JS runtime value. Only a brand key is erased. |
| `f32 & vec3` | two carriers have different layouts, so no one value is both. |
| `'x' in b` | a struct has exactly the fields its type declares, so the answer is in the type. Write the field access. |
| `number`, `boolean` | are not refused (Rule 4.6, change 0159). `boolean` is `bool`. `number` is inferred from its uses, and `f32` where none decides; a parameter takes its width from the calls. `f32`, `i32` and `u32` fix a width. |

**And one operator with nothing to be either.** `a >>> b` is refused for a cast and `>>`: a GPU shift is one
operator whose meaning the **operand's** kind fixes — `>>` on a `u32` is already the logical
shift, and on an `i32` the arithmetic one — so there is no third operator for `>>>` to be. §52
has the rest of the operator surface.

**And a host name is an unknown name.** `Date`, `window`, `JSON` and `fetch` have no source in a
`"use typeshade"` file (Rule 2.1): not WGSL, not the part of ECMAScript the ambient library
restates, and no §9.3 row. `Map` and `Set` have a source, but only as a kernel function's
parameter (Rule 2.1(b), §74); anywhere else they are refused. So `Date`, `window`,
`JSON` and `fetch` do not exist there, and a use of one is an unknown
name like any other, said once where it is used, by the code that owns the position: `TS8022`
for a value (`window`, `Date.now()`), a written target included (`Date = 1.`), and `TS8004` for
a callee (`fetch("x")`, where a string or a function handed to it adds nothing), in a body a call
lowers and in one no call lowers alike (an uncalled generic, a function that takes a function, a
method of a class nothing builds), where the lowering never reads it; and `TS8002` for a type
wherever it is written (`x: Date`, which emitted a struct of that name that Tint refused as an
unresolved type, and `B<Date>`, `B<vec3<Foo>>`, `0.5 as window`, `type A = Date`,
`implements Date`, `class C extends Date`, `interface I extends Date`, which said nothing once
the list was gone or were the struct collector's `TS8010`, which it keeps for a base the file
declares and does not collect as a struct). A binding of such a type, `uniform<Foo>`, adds
nothing at a read of it. A name the ambient library declares is declared, so `AnyClass` in a
mixin's constraint (§29) is taken. A type it declares for TypeScript's own use says so where a
shader type is due (`x: Number` is "not a shader type", with `f32`, `i32` or `u32` to write) and
where a value is (`Number(x)` is "a type, not a value", with `f32(x)`, `i32(x)` or `u32(x)` to
write); `Math` and `console` read as a value are objects of functions; and `Symbol`, which
TypeScript's `for…of` reads an iterator through, is no value a shader has. A name the file
imports is another file's. A name the file declares is the file's, whatever it spells, ahead of
the library's: an `enum Status { Error }`, a `window` parameter, a `class Date`, a local function
`self`, a `class Mat` or `class String`, an `interface Pick`. Two spellings are the exception,
`eval` and `arguments`: ECMAScript's strict mode, which every `"use typeshade"` file is in, lets
no declaration bind them, so a variable, a parameter or a function of either name is `TS8068`,
once, on the name, as it is TypeScript's TS1215 in the editor; a class, an enum, a namespace or
a type of the name is the file's, as TypeScript takes it. The front end kept a list of 59
such names and refused
each by its spelling, at the declaration and at every use, as `TS8012`, which is retired; its <!-- doc-refs: skip — a retired code, named as retired -->
number stays a gap. A declaration of the file also wins over the §9.3 constant `TAU`, the one constant left
(change 0112): an `enum TAU`, a `namespace TAU`, a `class TAU` or a `function TAU` read as a
value is the file's, as the editor reads it, and never τ. The same four of any other name are
the file's too. None of the four is a value a shader holds, and the
sentence says what the name is and the value it offers, once, where TypeScript's TS2322 about
`typeof E` stood beside it in the editor:
`TS8022 "E" is an enum, whose values are its members: E.A.`,
`"PI" is a namespace, not a value: its values are its members, PI.a.`,
`"TAU" is a class, not a value. Build one with "new TAU(...)".`, and `TS8099` for the function.
Any enum, namespace, class or type the file declares is told the same (`"I" is a type, not a
value.`); each said `Unknown identifier` of a name the file declares.

**And one mistake reads as one sentence.** A parameter whose annotation was refused no longer
adds that it "requires a TypeShade type annotation", which it has; a return no longer adds
"Unsupported return type"; a call to a function this file declares and could not lower no
longer says "Unknown function", which was untrue — the function is there, and its declaration
already said why. A call to a name nothing declares still says so, and names the function it
is spelled like (§7). A local whose declaration was refused, or that is declared from one that
was, says nothing more where it is read, assigned or written through (#171): after a refused
`const t = a * b`, `const u = t * 2.` binds no `u` either, and `return u` is not an unknown
identifier.

**And where two passes both saw the mistake, one of them stops** (proposal 0008). `for…in`,
`try` and `throw` in a body are refused once, with their reason, and no "Unsupported statement"
follows; at the top level the one sentence is that the top level cannot hold them. What a refused
`throw`, `await`, `yield`, template string or spread holds is part of the same mistake and is not
read again, so `throw new Error("x")` is one diagnostic, not four. An `async` function or a
generator is refused once, on the function, wherever it is written, in a body no call lowers too:
a shader function runs to completion in one call, with no event loop to wait on and nothing to
suspend it. The code is the one its position had: `TS8013` on a declaration, `TS8020` on a
function written as a value, `TS8035` on a class's method; a mixin's method is named on the
class that applies it, `TD.m`. The remedy removes `async` and `await`, or the `*`, and when the
return type written is the wrapper they return, `Promise<f32>` or `IterableIterator<f32>`, it
names the type to write instead, `f32`. An `await` or a `yield` inside it adds nothing, and
neither does a call of it, `h(a)`, `N.h(a)`, `c.m()` or `C.s()`, or a local declared from one,
`const y = h(a)`. An object literal's async method is the literal's one refusal, since a literal
holds fields. A `var` is refused once, `TS8013` in a body and `TS8014` at the top level or in a
namespace. One in a body is lowered as the `let` it would have been: a `var` that declares a
parameter or an earlier `var` again is that variable, as in JavaScript, and a sentence about the
declaration quotes it as written, `"var b" without an initializer needs a type annotation`, with `let` in its
remedy. Wherever it is written, a use of the name says nothing more, as for any refused
declaration: a read after the block the `var` is written in, and `N.x` for one in a namespace,
included. An interface or a type alias inside a namespace is refused once, and a type that names
it, `N.I`, says nothing more. A spread in a list is refused wherever it is written, before the
list is counted or asked for a type. When the lowering reads its operand as a vector or an array
of fixed length, the sentence names the elements to write, `"...a" spreads a list into a list,
which a shader array does not do: write its elements, a[0], a[1].`, and for a list that is the
spread alone it ends `, or a.slice() for a copy of the whole array.` (change 0142); where it reads none (a body
no call lowers, a namespace's constant, which reads no other by its short name, a struct), it
says `"...s" spreads into a list, which a shader array does not do: write the elements one by
one.` The name the list initializes, a local, a constant, a variable, a field or a static field,
says nothing more where it is used. A spread argument, `f(...args)`, keeps its own sentence, and
`...q` in a list assigned to, `[p, ...q] = a`, is a rest element, which the assignment's refusal of
its target says. A generic interface or object-type alias is refused at its declaration with the
class that says it (§32). Each of these is one diagnostic in the editor too: TypeScript's own
report of what the compiler refused whole (`Cannot find name 'Error'` in the `throw`, TS1308 on an
`await`, the `Promise` an async function names, a list with a spread as unassignable) is not in
its merged list, and neither is its TS2454 at a read of a refused `var`.

## 29. The mixin pattern

A mixin may add only methods to a fieldless base. The resulting class remains constructible,
with the same hidden GPU carrier as any other fieldless class (§26).

Roadmap 0.3 item T8. `class TintedDisc extends Tinted(Disc)` is a class whose base is decided by
running a function. TypeScript runs it at run time and gets a constructor; there is no run time
here, so TypeShade runs it when the file is compiled and gets a list of members.

What makes that work is what §26 settled: a struct is flat, and dispatch is static. `Tinted(Disc)`
has no observable existence of its own, no layout a value can have and no method anything calls
through, so it is not a struct. Its members are spliced into the class that applied it, behind
the base's fields and ahead of that class's own, which is the order TypeScript's own mixin
produces.

```ts
class Disc {
  center: vec2;
  radius: f32;
}

function Tinted<TBase extends AnyClass>(Base: TBase) {
  return class extends Base {
    tint: vec3;
    lit(cover: f32): vec3 {
      return this.tint * smoothstep(0., 1., cover);
    }
  };
}

class TintedDisc extends Tinted(Disc) {
  softness: f32;
}
```

```wgsl
struct TintedDisc {
  center: vec2<f32>,      // Disc's
  radius: f32,            // Disc's
  tint: vec3<f32>,        // the mixin's
  softness: f32,          // its own
}

fn TintedDisc_lit(self_: TintedDisc, cover: f32) -> vec3<f32> { … }
```

There is no `Tinted` in the emitted code and no `Tinted_lit`. Two classes applying one mixin each
carry their own copy of its methods, exactly as two classes extending one base do.

`AnyClass` is the ambient lib's name for the constructor type TypeScript needs before it will
take `class extends Base`: `new (...args: any[]) => object`. It is there so a shader author does
not have to know the incantation; declaring your own, as the TypeScript handbook does, reads the
same to this compiler, which never looks at the constraint of a mixin. What it does mean is that a mixin
type-checks in the editor before it compiles, which is the point of writing it in TypeScript.

**A mixin is a function whose body is one `return class … { … }`.** Its class expression may
extend the function's own parameter, which is where the argument goes; or a class this file
declares; or nothing, which is a mixin that only adds. The chain nests, innermost first:
`extends Named(Aged(Particle))` puts Particle's fields, then Aged's, then Named's, then the
class's own. `const AgedParticle = Aged(Particle)` names an application, and a class may extend
that name; the const holds a class, so it is no module constant and folds to nothing.

**A mixin may carry what a class carries.** A constructor, including one that calls `super(…)`
over a base that has one; a static function, which becomes the applying class's; a field typed
`builtin<"...">` or `location<n, T>`, or with no attribute, or with the decorated form of the
migration release, which reaches entry I/O the way any field does; a method
reading a field of the base it was mixed over.

**A name declared twice in the chain is an override, and the declaration closest to the value
wins**: the class over every mixin, an outer mixin over an inner one, silently, the way a
subclass method overrides a base's. Two FIELDS of that name written with different types are the
one case that is not an override but a change of layout, and it is reported: picking either
silently would change what the other's code reads.

**Refused, each in one sentence.** A function whose body is more than one `return` of a class,
since there is no run time for the rest of it to happen in; a call to a function this file does
not declare, since the class expression is read where it is written; a mixin applied to itself;
a base passed to a mixin whose class extends something else, so the base would go nowhere; a
mixin that extends its parameter and is given nothing.

## 30. Generics by monomorphisation

A concrete class argument retains its own methods. A declared base-class position may use the
read-only base-view proof in §26 after its type arguments have been resolved.

Roadmap 0.3 item T9. WGSL and GLSL ES 3.00 have no generics: a function has one signature and a
struct one layout. TypeScript has them, and a shader author reaches for them, so a generic
declaration is compiled **once per set of argument types the program uses it with**, the files
it imports included (§68). That is what monomorphisation is, and it is the only way a generic
can reach either target.

```ts
function pick<T>(c: bool, a: T, b: T): T {
  return c ? a : b
}

const gain = pick(uv.x > 0.5, 1.2, 0.6)                    // pick_f32
const tint = pick(uv.y > 0.5, vec3(0.9, 0.4, 0.3), …)      // pick_vec3
```

```wgsl
fn pick_f32(c: bool, a: f32, b: f32) -> f32 { … }
fn pick_vec3(c: bool, a: vec3<f32>, b: vec3<f32>) -> vec3<f32> { … }
```

Nothing called `pick` is emitted: a generic is not a function the module has, its instances are.
Two calls at the same types reach one instance; a generic nothing calls emits nothing at all.
`examples/gallery/generic-helpers/generic-helpers.shade.ts` is the gate's evidence.

**A type parameter is a type wherever a type is written**: a parameter, a return, inside
`array<T, N>`, and a local declaration in the body. It shadows a type of the same name, the way
TypeScript's does. The substitution is not a rewrite of the source: a type parameter is a NAME,
and the one place a name becomes a shader type binds it there, so the declaration's own nodes
are lowered unchanged.

**What settles the type arguments** is either what the call writes, `id<u32>(1)`, or what its
arguments show: a parameter written as the type parameter, or as `array<` it `, N>`. A generic
calling a generic passes its own type arguments through, so `id<T>(a)` inside `relay<T>` resolves
to whatever `relay` was instantiated at. There is no type checker here, so a parameter neither
form reaches is refused, naming the type argument as the fix.

**Arithmetic on a type parameter is TypeScript's limit, not this one.** `a + a` on an
unconstrained `T` is `Operator '+' cannot be applied to types 'T' and 'T'` in the editor, before
this compiler sees it. A generic here composes calls, selects, indexes and field reads;
`<T extends number>` is the constraint that admits scalar arithmetic, and the math builtins are
already generic over `Numeric`.

**A member read is TypeScript's limit too.** A value of a type parameter with no constraint has no
members, so `q.v` in `function g<Q>(q: Q) { return q.v; }` is refused in both halves:
`"Q" has no constraint, so a value of it has no "v". Write <Q extends A>.` (`TS8022`). The sentence
names the one class or interface of the file that has the members, and else an example of the
form, `<Q extends { v: f32 }>`. A constraint of `unknown`, or of another such type parameter,
gives no members either. The compiler follows a parameter, a local, a field of `this` and an
element of an array. It leaves to the editor a read through a call (`id(q).v`), and a read in a
function that tests the value (`q instanceof A`, `isA(q)`), which may narrow it. A type parameter of
a function or a class whose constraint leads back to it is refused once: `Type parameter "Q" extends
itself: its constraint, A | Q, leads back to "Q". Write <Q extends A>.` (`TS8002`).

**Refused, each in one sentence.** A call nothing in which says what the type parameter is; the
wrong number of type arguments; a type argument that names no type; a type argument that does not
fit the constraint of its type parameter, `id(x)` of an `f32` where `id<T extends vec2>` (`TS8003`:
`"T" of "id" extends vec2, and this call makes it f32, which does not fit.`). The compiler reads a constraint of numbers,
booleans, vectors, matrices and arrays; one that names members is the editor's to check. An argument whose type is
not the parameter's is the ordinary mismatch, reported against the instance once it exists.

**A method takes type parameters too**, an instance one and a static one (Rule 8.9). It is compiled
once for each set of type arguments its calls use, as the function is: with `m<T>(x: T): T` in a class
`C`, `c.m(1.5)` calls `C_m_f32` and `c.m(u32(1))` calls `C_m_u32`. A class that inherits it has instances
of its own, and in a generic class the method reads the type arguments of both. A method that never
writes its type parameter is one function, as if it declared none. Two forms are not
supported yet, and each refusal says so: a call on an object whose class is known only at run time (a
base type or an interface that holds one of several classes, `TS8099`), and a field that holds a generic
function (`TS8035`), which a generic method replaces.

A generic CLASS is §32, by the same rule and for the same reason.

## 31. A conditional on a struct or an array

Issue #113. `c ? a : b` where the two arms are structs, or fixed-length arrays, is a value chosen
at run time, and **neither target has an operator for it**. Measured on the real backends:

| target | the obvious spelling | verdict |
| --- | --- | --- |
| WGSL | `select(Ray, Ray, bool)` | Tint: `no matching call to 'select(Ray, Ray, bool)'` — `select` is declared for a scalar or a vector, and WGSL has no ternary at all |
| GLSL ES 3.00 | `((c) ? r1 : r2)` | WebGL2: `'?:' : ternary operator is not allowed for structures in ESSL 1.0 and webgl`, and the same for arrays |

The GLSL row is worth reading twice: the ES 3.00 spec's ternary takes any two operands of one
type, so the spec says a struct is fine. The driver says no, and the driver is what the emitted
code has to satisfy.

So the conditional is hoisted into a slot and an `if`, exactly as §19's multi-arm conditional
expression is hoisted into a slot and a `switch`, and for the same reason: the targets have the
statement, not the expression.

```wgsl
var _sel0: Ray;
if ((p.x > 0.5)) {
  _sel0 = r1;
} else {
  _sel0 = r2;
}
let r = _sel0;
```

```glsl
Ray _sel0;
if ((p.x > 0.5)) {
  _sel0 = r1;
} else {
  _sel0 = r2;
}
Ray r = _sel0;
```

**A helper function would have been shorter and wrong.** Its arguments are evaluated before the
call, so both arms would run, and an arm holding a call that `discard`s would then discard
unconditionally. The `if` keeps each arm on its own branch, which is what the source says and
what the CPU oracle already does. It also retires a documented under-fix: the ANGLE workaround
that hoists a struct constructor out of a position that target dislikes used to skip a
conditional's arms for exactly that reason, and now hoists inside the branch instead.

A scalar or a vector conditional keeps the operator each target has, `select` on WGSL, and on
GLSL `mix` with a bool for a float result and the ternary for any other, while its arms are cheap.
One whose arm is costly is hoisted the same way (change 0097, Rule 7.2), so the arm not taken does
not run: `select` and `mix` evaluate both arms, and `hit ? shade(hit) : background` ran `shade` for every pixel. The cost of an arm
is the sum over its nodes, a call of a function of the module 16, a texture builtin 8, any
other builtin call 2, an operation or a constructor 1, a literal, a name, a member or an index
0, and an arm at 8 or more is costly. `x > 0.5 ? heavy(x) : 0.` becomes
`var _sel0: f32; if ((x > 0.5)) { _sel0 = heavy(x); } else { _sel0 = 0.0; }`, and
`x > 0.5 ? x * 2. : x * 3.` stays `select((x * 3.0), (x * 2.0), (x > 0.5))`. The saving is
the arm not taken, where the lanes of a workgroup agree on the condition: where they disagree,
the hardware runs both arms for the whole group, and the `if` saves nothing. An arm that holds
a derivative, an implicit-LOD sample, a barrier, or a call of a function that reaches one keeps
`select`: the uniformity analysis of Rule 8.5 ran in the front end on the `select`, and an
`if` on a non-uniform condition would put the collective operation outside uniform control
flow. A componentwise `select`, with a vector condition, keeps the operator. A conditional
inside a loop body hoists inside that body, never out of it. The CPU backends read the IR,
where the conditional is still a conditional, and need none of it.
`examples/gallery/pick-composite/pick-composite.shade.ts` is the gate's evidence for the composite on both targets;
`src/core/passes/select-composite.test.ts` pins the cost rule, and the perf gate's `branch`
case (`docs/performance.md`) measures it.

**Why nothing caught it.** No example carried the shape, so the gate had never compiled one. The
constant folder hides the easy case as well: `true ? a : b` folds, and two identical arms CSE to
one binding, so it takes a runtime condition AND two distinguishable arms to reach at all.

## 32. A generic class

Generic class instantiation preserves optional absent identity (§76, change 0098):
`Box<f32 | null>` and `Box<f32 | undefined>` have different logical types even though their
optional payloads share a physical layout.


Derived values of a generic base instance follow the same read-only base-view proof as ordinary
classes (§26); the proof compares the resolved field types and inherited method bodies.

A generic class may have no instance data fields: its type arguments still specialize its
methods, and each used instance remains constructible as a fieldless value (§26).

Roadmap 0.3 item T9, the class half of §30. A WGSL or GLSL struct is **one layout**, its fields'
types fixed, so a generic class is collected **once per set of type arguments the program writes
it with** (§68).

```ts
class Slot<T> {
  a: T
  b: T
  constructor(a: T, b: T) {
    this.a = a
    this.b = b
  }
  either(c: bool): T {
    return c ? this.a : this.b
  }
}

const gain = new Slot<f32>(1.15, 0.55)                        // Slot_f32
const tint = new Slot<vec3>(vec3(0.95, …), vec3(0.18, …))     // Slot_vec3
```

```wgsl
struct Slot_f32 { a: f32, b: f32, }
struct Slot_vec3 { a: vec3<f32>, b: vec3<f32>, }
fn Slot_f32_either(self_: Slot_f32, c: bool) -> f32 { … }
fn Slot_vec3_either(self_: Slot_vec3, c: bool) -> vec3<f32> { … }
fn Slot_f32_new(a: f32, b: f32) -> Slot_f32 { … }
```

Nothing called `Slot` is emitted, and a generic class nothing writes emits nothing at all.
`examples/gallery/generic-class/generic-class.shade.ts` is the gate's evidence on both targets.

**The instances are read off the source, not discovered as the lowering runs.** A struct has to
exist before anything is lowered against it: its methods are functions of the module, its fields
decide every layout that holds it, and the inheritance splice runs over the collected list. Every
use is a type node, an `extends`, or a `new`, and all three are visible syntactically, so one
walk finds them. A type argument may itself be an instance, `Box<Box<f32>>`, and a class inside a
namespace is reached by its dotted name, `N.Pair<f32>`.

**A type parameter's default is read the way TypeScript reads it.** `class Level<T = f32>` makes
`Level` and `Level<f32>` one struct, and a use may leave out every parameter that has one.

**A `new` may leave its type arguments to inference**, as TypeScript's does. This front end is
syntactic and has no argument types where the structs are collected, so the expression is
answered from the instances the file writes elsewhere: when there is exactly one, a bare `new`
can only be building that one, and the constructor's own argument check catches a call that does
not fit it. With several, one sentence says to write the type argument.

**A static belongs to the class, not to an instance.** TypeScript refuses a static that mentions
the class's type parameters outright, so a static is the same function however many instances
there are: one copy, under the class's own name, `Level_unit`.

**A base written with type arguments is the instance it names.** `class Marked extends Slot<f32>`
inherits `Slot_f32`'s fields and its methods, and the inherited bodies are read under the
binding they were written for. Before this item that was refused, with "one declaration per
argument set" as the reason — which is what a generic class now is.

**Arithmetic on a type parameter is TypeScript's limit here too**, so a generic class holds,
selects, indexes and returns, and the arithmetic happens on what it gives back. A member read of
a value of a type parameter, and a type parameter that extends itself, are refused as in §30.

**Refused, each in one sentence.** A type argument that is itself a type parameter, because it
names no layout until the declaration around it is instantiated; the wrong number of type
arguments. A surplus argument is reported once and the instance is still collected from the ones
the class declares, so the mistake does not take the struct, and every use of it, down with it.

**A generic interface or object-type alias is not collected per instance**, so one that something
uses, directly or through a plain alias (`type GF = G<f32>`), is refused at its declaration with
the spelling that is: `"G" is a generic interface; a generic struct is written as a class, class
G<T> { x: T } (surface §32).` Nothing that names `G<f32>` adds to that sentence (proposal 0008): a
parameter or a return of a function, a method, a static function, a constructor or a function a
field holds, and a call, a `new` or a local declared from one, in the file that declares it or
one that imports it; a local, a module constant or variable, a binding that holds one or an array
of them, and an `as` that claims one, with a read of each; and a field of a class or an
interface, which a literal of it leaves out, and a struct left with no other field, which is
refused with it. A generic alias of another type, `type Arr<T> = array<T, 4>`, is not refused at
its declaration; each use of it is (`TS8002`).

## 33. A storage texture

Roadmap 0.4 item 10. An image a shader reads and writes **by texel coordinate**, with no sampler
and no filtering. The format and the access mode are part of its TYPE, as they are in WGSL, and
are written as string literal types so `tsc` checks them in the editor.

```ts
declare const dst: texture_storage_2d<"rgba8unorm", "write">
declare const acc: texture_storage_2d<"r32float", "read_write">
declare const ids: texture_storage_2d<"rgba8uint", "write">

@compute([64, 1, 1])
export function paint(gid: builtin<"global_invocation_id">): void {
  const at: vec2i = …
  const seen = textureLoad(acc, at)
  textureStore(acc, at, vec4(seen.x + 1., 0., 0., 0.))
  textureStore(dst, at, vec4(uv.x, uv.y, 0.5, 1.))
  textureStore(ids, at, vec4u(x, y, u32(1), u32(255)))
}
```

```wgsl
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var acc: texture_storage_2d<r32float, read_write>;
textureStore(dst, at, vec4<f32>(uv.x, uv.y, 0.5, 1.0));
```

**WGSL only.** GLSL ES 3.00 has no image load/store at all — that is ES 3.10 — so a module
carrying one emits WGSL alone, as a storage buffer or an atomic does; `compile()` emits no GLSL
text for it, and a storage texture on the WebGL2 tier is a runtime texture (§69, Rule 11.11). Measured on a driver
rather than read off the spec: `layout(rgba8) uniform writeonly image2D` is `'rgba8' : invalid
layout qualifier: not supported`, and asking for the extension that would bring it is
`extension is not supported`.

**On WebGL2, a compute entry's storage texture is memory.** A compute entry still runs on
WebGL2 (change 0054, fifth amendment): its pass program holds each storage texture it reaches
as a memory root of words, four a texel, the texels in row order and layer after layer. The
executor reads the texture into the root before the first pass and draws the root back into the
texture after the last, so a store takes the write log and the phased order every other store
takes (§25). A store outside the texture is dropped, and a load outside it reads the nearest
texel inside, two of the results WGSL allows. A texel of a format with fewer than four channels
is kept as the texture gives it back, so a `read_write` load after a store reads what WebGPU's
does. The format decides whether WebGL2 can draw the root back: `rgba8snorm` that the entry
writes has no WebGL2 render target, and is refused with that reason; a float format needs
`EXT_color_buffer_float`, which the dispatch asks the context for and refuses without. A draw
and `compile()`'s GLSL keep no storage texture, as the paragraph above says. In the call layer a
storage texture is the parameter of a kernel function (§65, change 0077), whose host value is a
`Texture` a device made with `device.texture({ size, format, storage: true })`; a module binding
of one has no host value there, so only the program runtime binds it (§69).

**A storage texture is not a sampled texture**, and they are different IR kinds so that every
site which must decide between them fails to compile until it does. A sampled texture is read
through a sampler and carries an element type; a storage one is addressed directly and carries a
format and an access mode. `textureSample` on a storage texture and `textureStore` on a sampled
one are each refused with the other's name.

**The format decides the texel.** A `"…uint"` format stores a `vec4u`, a `"…sint"` one a
`vec4i`, and every other one — unorm, snorm and float — a `vec4`. The ambient lib says the same
thing with a conditional type, so the editor refuses a mismatched store before this compiler
does. **The access mode decides the calls**: `textureLoad` needs `"read"` or `"read_write"`,
`textureStore` needs `"write"` or `"read_write"`. A `textureStore` is refused in a vertex entry, or in a
helper a vertex entry reaches, in one sentence: WGSL allows a texture write in a fragment or
compute stage only. On an array texture the layer is retyped to an integer like every other
layer, so `textureStore(dst, at, 0, texel)` writes layer `0` and not a `0.0` Tint would refuse.

### Two refusals Tint does not make

**Tint compiles a shader; a device binds one.** Asked directly, Tint accepts every format at
every access mode. A real device, asked to build a bind group layout for each pair, does not:

| written | Tint | a device |
| --- | --- | --- |
| `texture_storage_2d<rgba8unorm, write>` | accepts | accepts |
| `texture_storage_2d<rgba8unorm, read_write>` | **accepts** | `RGBA8Unorm does not support storage texture access ReadWrite` |
| `texture_storage_2d<rg16float, write>` | **accepts** | `RG16Float does not support storage texture access WriteOnly` |

So this surface refuses both, with the reason and the fix. `"read_write"` is `"r32uint"`,
`"r32sint"` and `"r32float"` and nothing else; a format outside the sixteen every device stores
to with no feature requested (`rgba8unorm`, `rgba8snorm`, `rgba8uint`, `rgba8sint`,
`rgba16uint`, `rgba16sint`, `rgba16float`, `r32uint`, `r32sint`, `r32float`, `rg32uint`,
`rg32sint`, `rg32float`, `rgba32uint`, `rgba32sint`, `rgba32float`) is not a format here.
Either spelling would otherwise pass the compile gate and fail at `createBindGroupLayout`,
which is a wrong program emitted without a diagnostic — the shape issue #113 was.

**What the host is told.** A `storage-texture` entry carries `storageFormat` and
`storageAccess`, always set, in WebGPU's own spelling (`write-only`, `read-only`,
`read-write`) rather than WGSL's: a host passing the WGSL words through gets a validation error.
The bind group layout has to repeat the shader's format exactly.

**The write is an effect.** `textureStore` returns nothing, so an optimizer that read it as a
pure call would drop every one and emit an entry whose body does nothing. It sits in the
effectful set beside the atomics and the barriers, and it writes the binding at its first
argument's root. The CPU oracle has no texture memory, so the write goes nowhere there — the
same contract a texture read already keeps, where a load yields opaque black.
`examples/gallery/storage-texture/storage-texture.shade.ts` is the gate's evidence on Tint.

## 34. A shadow map, read by comparison

Roadmap 0.4 item 11. The texture a shadow pass wrote is a **depth texture**: single-channel
float with no element type of its own. The read that applies to it is not a sample but a
**comparison** — a reference depth against the texel, through a `sampler_comparison`, yielding
how much of the filter footprint passed. That number is the light factor.

```ts
declare const shadowMap: texture_depth_2d;
declare const shadowSmp: sampler_comparison;
declare const cascades: texture_depth_2d_array;

const lit = textureSampleCompare(shadowMap, shadowSmp, uv, depthHere);
const litFar = textureSampleCompareLevel(cascades, shadowSmp, uv, band, depthHere);
```

```wgsl
@group(0) @binding(0) var shadowMap: texture_depth_2d;
@group(0) @binding(1) var shadowSmp: sampler_comparison;
let lit = textureSampleCompare(shadowMap, shadowSmp, uv, depthHere);
```

```glsl
precision highp sampler2DShadow;
uniform sampler2DShadow shadowMap;
float lit = texture(shadowMap, vec3(uv, depthHere));
float litFar = textureGrad(cascades, vec4(uv, float(band), depthHere), vec2(0.0), vec2(0.0));
```

**Portable, unlike a storage texture.** Both targets have a spelling, so a module carrying one
emits both halves and needs no capability. What differs is where the comparison lives. WGSL
keeps the texture and the sampler as **two bindings** and puts it on the sampler. GLSL ES 3.00
**fuses** them into one `sampler2DShadow` and folds the reference **into the coordinate** —
`vec3(uv, depth_ref)`, and `vec4(uv, layer, depth_ref)` on the array, where the layer folds in too — the
same fold the array layer already takes. A shadow sampler has no default precision in GLSL
(§4.5.4 gives one to `sampler2D` and `samplerCube` only), so the header declares one; without
it a real driver refuses the shader.

**Measured, on Tint and on a WebGL2 driver.** Every accepted shape above compiles on both.
Four refusals were measured too, and this surface says each first, in the author's own file:

| written | Tint | this compiler |
| --- | --- | --- |
| an ordinary `sampler` in `textureSampleCompare` | `no matching call` | `compares through a sampler_comparison; got sampler` |
| a `sampler_comparison` in `textureSample`, `textureSampleLevel`, `textureSampleBias` or `textureSampleGrad` | `no matching call` | `filters a texel through an ordinary sampler` |
| a value that is no sampler (a vector, a number, a texture) where one of those four takes its sampler | `no matching call` | `reads through an ordinary sampler; got vec2` |
| `textureSampleCompare` in a compute entry | `built-in cannot be used by compute pipeline stage` | `is only valid in a fragment shader` |

The two sampler kinds are **not interchangeable in either direction**, and they are two IR kinds
rather than a flag on one, so no site can read one as the other by accident. `tsc` refuses the
same four through the ambient lib, before this compiler sees the file.

**`textureSampleCompare` is fragment-only; `…Level` is not.** The first uses the implicit level
of detail, which needs the derivatives only a fragment quad has, and joins `dpdx` and `fwidth`
in the fragment-only set. `textureSampleCompareLevel` samples level 0 and is legal in any
stage — which is what `textureLod(…, 0.0)` is on GLSL, **on the 2D form**. GLSL ES 3.00 has no
`textureLod` for `sampler2DArrayShadow` at all: the first bake of the example passed Tint and
failed the WebGL2 half of the gate with `'textureLod' : no matching overloaded function found`.
The array form therefore spells level 0 as `textureGrad` with zero gradients — a level of
detail of −∞, clamped to the base level — which the same driver takes in a fragment and in a
vertex stage. One of four spellings guessed from the spec was wrong, and the gate is what
caught it.

**A depth texture is its own IR kind**, for the reason a storage texture is (§33): it is a
different thing at every site — no element type, yields `f32` not `vec4`, only some calls apply
— so every existing `kind === 'texture'` switch keeps meaning "sampled" and a site that must
decide fails to compile until it does. The comparison-ness stays on the **sampler**, as WGSL has
it, so the IR keeps modelling its closest target.

**A plain read of a depth texture is refused for now, with the reason.** `textureSample` with an
ordinary sampler, or `textureLoad`, on a `texture_depth_2d` is legal WGSL and Tint takes it.
On GLSL the combined sampler's type is decided by the *read* — `sampler2D` for a plain one,
`sampler2DShadow` for a comparison — so a depth texture read both ways in one module needs
WebGPU's separate samplers, which GLSL ES 3.00 has no form of. That is a capability of its own
(`separateSamplers`, one texture through samplers of different kinds) and a later item; until
it lands every depth read is a comparison and the GLSL combined type is one spelling per dim.
The refusal names the read that does apply.

**What the host is told.** A depth texture reflects as `resourceKind: 'texture'` with
`textureDepth: true` — the same `GPUBindGroupLayoutEntry.texture` member a sampled texture
takes, with `sampleType: 'depth'` — and no `textureElem`, since it has no element. A comparison
sampler reflects as `resourceKind: 'sampler'` with `samplerComparison: true`, for
`GPUSamplerBindingLayout.type: 'comparison'`. Both flags are always set on their kind and absent
on every other, so a host never reads absence as "not depth" on a buffer.

**The CPU twins yield 1.** The CPU tier does not read a depth texture yet (not supported yet on the CPU tier, Rule 11.7). A comparison yields a *factor*, and
the placeholder that leaves the rest of the shader alone is the identity for the multiply it
feeds — where a texel read yields opaque black, because a texel has no identity and a factor
does. `examples/gallery/shadow-compare/shadow-compare.shade.ts` is the gate's evidence on both targets.

## 35. Cube and 3D textures, bias and gradients

Roadmap 0.4 item 12, the portable half. A **cube texture** is six faces looked up by a
*direction*; a **3D texture** is a volume addressed by a `vec3` coordinate. Both are core in
both targets — WGSL `texture_cube<f32>` / `texture_3d<f32>`, GLSL ES 3.00 `samplerCube` /
`sampler3D` — so a module carrying one emits both halves and needs no capability. Two sampling
forms join them, `textureSampleBias` and `textureSampleGrad`, and the depth texture of §34
gains its cube, `texture_depth_cube`, the shadow map of a point light.

```ts
declare const env: texture_cube<f32>;
declare const lut: texture_3d<f32>;
declare const pointShadow: texture_depth_cube;

const sky = textureSample(env, smp, dir); // by direction
const glossy = textureSampleBias(env, smp, dir, 2.); // the implicit level, shifted coarser
const graded = textureSampleLevel(lut, smp, sky.rgb, 0.); // the colour IS the coordinate
const detail = textureSampleGrad(albedo, smp, uv, ddx, ddy); // explicit gradients, any stage
const lit = textureSampleCompare(pointShadow, shadowSmp, normalize(toLight), length(toLight));
const size = textureDimensions(lut); // vec3u: a volume's size is three wide
```

```wgsl
@group(0) @binding(0) var env: texture_cube<f32>;
@group(0) @binding(1) var lut: texture_3d<f32>;
let glossy = textureSampleBias(env, smp, dir, 2.0);
let detail = textureSampleGrad(albedo, smp, uv, ddx, ddy);
```

```glsl
precision highp sampler3D;
precision highp samplerCubeShadow;
uniform samplerCube env;
uniform sampler3D lut;
vec4 glossy = texture(env, dir, 2.0);
vec4 detail = textureGrad(albedo, uv, ddx, ddy);
float lit = texture(pointShadow, vec4(dir, ref));
uvec3 size = uvec3(textureSize(lut, 0));
```

**One read id per shape, and the width rides on the type.** `textureSample` on a cube is the
same neutral id as on a 2D texture — WGSL spells both `textureSample`, GLSL both `texture` —
because the coordinate's width is a fact about the *texture's* type, not about the call. What
the front end adds is the check: a `vec2` on a cube, a `vec3` on a 2D texture, a `vec2i` fetch
on a 3D one, a gradient of the wrong width — each is refused at the argument, in the author's
own file, where Tint would say `no matching call` and a WebGL2 driver `no matching overloaded
function` about generated code. The two shapes that *do* restructure their arguments are their
own ids, per the rule the array layer is written under (§34): a **3D size** is `uvec3` where the
2D wrapper is `uvec2` (`textureDimensions3d`), and a **cube comparison** folds the reference into
a `vec4` where the 2D one folds it into a `vec3` (`textureSampleCompareCube`). A cube's own size
is two wide on both targets — the size of one face — so it keeps the 2D id.

**Measured, on Tint and on a WebGL2 driver.** Every accepted shape above compiles on both.
Three facts decided the design:

| shape | Tint | WebGL2 driver | so |
| --- | --- | --- | --- |
| `textureSampleBias` outside a fragment stage | `built-in cannot be used by compute pipeline stage` | `no matching overloaded function` (vertex) | fragment-only, with `textureSample` and `dpdx` |
| `textureSampleGrad` in a compute / vertex stage | accepts | accepts | any stage |
| `textureLod` on `samplerCubeShadow` | — | `no matching overloaded function` | level 0 is `textureGrad` with zero `vec3` gradients, as on the 2D array shadow |

A bias shifts the *implicit* level of detail, which needs the derivatives only a fragment quad
has; explicit gradients need none. The shadow-cube `textureLod` gap is the one §34 met on the
2D array, met again one dim over, and answered the same way — a zero gradient is a level of
detail of −∞, clamped to the base level.

**What a cube cannot do.** Neither target has a texel fetch for a cube: WGSL's `textureLoad`
and GLSL's `texelFetch` both stop at 2D, 2D array and 3D. `textureLoad(env, …)` is therefore
refused with the read to use instead. It follows that an **integer cube** has no read on this
surface: a cube is only sampled and sampling is float-only, so `texture_cube<u32>` is refused
at the declaration — once, with the reason, rather than at a read that would have to explain
both facts — and `tsc` refuses it too, since the ambient `texture_cube<E extends f32>` admits
no other element. `textureGather`, the read an integer cube does have, is the WGSL-only half of
this item and lifts the refusal when it lands. `textureNumLayers` names what a cube and a 3D
texture have instead of layers (six faces; depth, `textureDimensions(t).z`).

**Precision.** GLSL ES 3.00 §4.5.4 predeclares a default precision for `sampler2D` and
`samplerCube` only, so the header declares one for `sampler3D`, `samplerCubeShadow` and every
integer-prefixed form (`usampler3D`), and none for `samplerCube` — derived from the type
spelling, as before, so a new sampler type cannot declare itself without its line.

**What the host is told.** `textureDim` is now `'2d' | '2d-ms' | '2d-array' | 'cube' | '3d'`,
the value `GPUTextureViewDescriptor.dimension` takes; a depth cube reflects with
`textureDim: 'cube'` and `textureDepth: true`. The CPU twins keep their contracts: a bias or
gradient sample yields opaque black, a cube comparison yields 1 (the identity for the lighting
multiply, §34), and a 3D size yields 1×1×1. `examples/gallery/cube-env/cube-env.shade.ts` is the gate's evidence
on both targets.

**The other half is §36.** `texture_cube_array`, `texture_1d` and `textureGather` are WGSL-only,
each its own derived capability with no GLSL profile row, the way a storage texture fails closed
(§33).

## 36. The WGSL-only textures: `texture_1d`, `texture_cube_array`, `textureGather`

Roadmap 0.4 item 12, the second half. A **1D texture** is a row of texels addressed by one
number, the shape a transfer function or a colour ramp takes. A **cube array** is N cube maps in
one binding, looked up by a direction and a layer; its depth twin, `texture_depth_cube_array`, is
the shadow maps of N point lights. **`textureGather`** reads the four texels a linear filter would
blend at mip level 0, one channel each, as a `vec4`, in any stage; **`textureGatherCompare`** does
the same through a comparison sampler and returns four pass results. The design is read straight
off the spec (§17.7.2, §17.7.3) and Tint's `core.def`.

```ts
declare const ramp: texture_1d<f32>;
declare const envs: texture_cube_array<f32>;
declare const pointShadows: texture_depth_cube_array;

const heat = textureSample(ramp, smp, uv.x); // one number in
const steps = textureDimensions(ramp); // u32: one wide
const sky = textureSample(envs, smp, dir, layer); // the layer after the direction
const reds = textureGather(0, albedo, smp, uv); // component FIRST: 0 is red, 3 is alpha
const passes = textureGatherCompare(shadow, shadowSmp, uv, depthRef); // no component: one channel
const lit = textureSampleCompare(pointShadows, shadowSmp, dir, layer, depthRef);
```

```wgsl
@group(0) @binding(0) var ramp: texture_1d<f32>;
@group(0) @binding(1) var envs: texture_cube_array<f32>;
let reds = textureGather(0, albedo, smp, uv);
let passes = textureGatherCompare(shadow, shadowSmp, uv, 0.5);
```

**Three capabilities, derived. Not supported yet on the WebGL2 tier (Rule 10.5).** The GLSL
lowering of `texture_1d`, `texture_cube_array` and `textureGather` is deferred (Rule 10.5).
Measured on a WebGL2 driver, for the record: `sampler1D` is a *reserved word*,
`samplerCubeArray` needs `GL_EXT_texture_cube_map_array`, which the driver reports "not
supported", and `textureGather` arrived in ES 3.10 ("no matching overloaded function"). Those
are API facts, and the lowering is TypeShade's work (OD-11). So each is a **derived** capability —
`texture1d` and `textureCubeArray` from a binding's type, `textureGather` from a call — with a
WGSL row and no GLSL row, the pattern `storageTexture` set (§33): the gate fails the module
closed on GLSL before any emit, `enables` cannot name them, and `reflect().requiredFeatures`
tells the host which ones a module needs. Three capabilities rather than one because a module
that uses a cube array and no gather should not be told about gather. On Tint every shape here
was measured accepted, gather in a compute stage too (a one-off probe that was not kept in the tree).

**The argument order is the spec's.** WGSL puts the **component first** on a colour texture and
has **none** on a depth texture, whose texels have one channel; the layer follows the coordinate
on an array; the reference follows the layer on the compare form. This surface keeps that order
rather than inventing a TypeScript-flavoured one, so a WGSL author's muscle memory carries over
and the spec's own tables document the calls — the front end finds the texture by its *kind*
rather than its position. The component must be a whole number from 0 to 3 **written in the
call**: WGSL requires a const-expression there and makes any other value a shader-creation
error, so it is refused here, at the argument, with the channel names. `textureGather`'s result
takes the texture's element (`vec4<u32>` on a `texture_cube<u32>`), which is what makes an
**integer cube** readable at last: §35 refused `texture_cube<u32>` at the declaration because a
cube has no texel fetch and sampling is float-only; gather is the read it has, so the
declaration is admitted now and `textureSample` on it names `textureGather`.

**One id per argument structure, never a spelling that depends on the texture.** The cube-array
sampling forms are their own ids (`textureSampleCubeArray`, …`LevelCubeArray`, …`BiasCubeArray`,
…`GradCubeArray`, …`CompareCubeArray`, …`CompareLevelCubeArray`) rather than the 2d-array ones,
even though GLSL never emits either: the 2d-array spellings fold the layer into a
`vec3(uv, layer)`, which would be well-formed and *wrong* text for a cube array, and an id's
text must never depend on the texture it happens to be called on. The gathers are six ids by
the same rule (`textureGather`, `…Array`, `…Depth`, `…DepthArray`, `…Compare`,
`…CompareArray`); a cube gathers with the 2d id, since the coordinate's width rides on the type.
`textureDimensions` on a 1d texture is `textureDimensions1d`, a `u32` where the 2d wrapper is a
`uvec2`.

**What a 1d texture cannot do.** WGSL gives it `textureSample`, `textureSampleLevel` and
`textureLoad` only — no bias, no gradients, no gather, no layers — and each is refused in one
sentence naming the reads it has. A coordinate is checked for width like every other dim: a
`vec2` on a `texture_1d` is "takes a single f32 coordinate; got vec2".

**Fragment-only, under the name the author wrote.** `textureSample`, `textureSampleBias` and
`textureSampleCompare` on a cube array join the fragment-only set as their own ids, and the
message strips the `CubeArray` suffix: `"textureSampleBias" is only valid in a fragment shader`.
Gather takes no implicit derivative and is legal in any stage, which Tint confirms.

**What the host is told.** `textureDim` gains `'1d'` and `'cube-array'`; a depth cube array
reflects `textureDim: 'cube-array', textureDepth: true`. The CPU twins: a colour gather yields
opaque black, a depth gather the far plane (four 1s — nothing occludes), a gather compare four
1s (the identity for the multiply each feeds), a 1d size 1. `examples/gallery/cube-array-gather/cube-array-gather.shade.ts`
is the gate's evidence on the Tint half.

**Not here, by the audit's word.** The offset variants of every sampling builtin,
`textureNumLevels`, `textureSampleBaseClampToEdge`, `texture_external`, the storage 1d and 3d
textures: the spec audit lists each with its portability, and they become their own items
rather than riding this one. `u32` array indices and levels, where WGSL takes either integer,
were on this list until §42 took them.
`textureNumSamples` and `texture_depth_multisampled_2d` were on this list until §37 took them.

## 37. A multisampled texture, read one sample at a time

Roadmap 0.4 item 13. The type existed — `texture_multisampled_2d` and the `msaaTextureLoad`
capability — and nothing read it. This is the read: `textureLoad(t, coords, sampleIndex)` yields
one sample, `textureNumSamples(t)` says how many there are, and `textureDimensions(t)` the size.
The depth twin, `texture_depth_multisampled_2d`, is the depth attachment of an MSAA target,
loaded the same way and yielding an `f32`.

```ts
declare const msaa: texture_multisampled_2d<f32>;
declare const depthMs: texture_depth_multisampled_2d;

const c: vec2i = vec2i(p.xy);
const s0 = textureLoad(msaa, c, 0); // the third argument is a SAMPLE INDEX, not a level
const n = f32(textureNumSamples(msaa));
const depth = textureLoad(depthMs, c, 0); // f32
```

**Nothing else applies.** WGSL §6.6.3: a multisampled texture "cannot be used with a sampler".
Every sampling, comparison and gather form is refused in one sentence that names the load, and
so is `textureNumLayers` (samples, not layers). `textureNumSamples` on a single-sample texture
is refused the same way. The sample index is an integer like a level: a bare `3` is retargeted,
a fractional one refused.

**Not supported yet on the WebGL2 tier (Rule 10.5).** The GLSL lowering of a multisampled read
is deferred, so `msaaTextureLoad` fails the module closed on that target, by the capability the
binding already derived, before any emit, for the depth twin too. (GLSL ES 3.00 has no
`sampler2DMS`; that type is ES 3.10.) The reads are their own ids (`textureLoadMs`, `textureLoadDepthMs`,
`textureDimensionsMs`, `textureNumSamples`) rather than the 2d ones: `texelFetch(t, c, int(s))`
would be well-formed, wrong text for a sample index, and the 2d size wrapper's `textureSize(t,
0)` takes a level a multisampled texture has none of.

**The element is no longer pinned to `f32`.** §6.6.3 parameterises the type by `f32`, `i32` or
`u32`, and `textureLoad` yields `vec4<T>`. The pin (X-GIS #1703) made an integer multisampled
texture unrepresentable while nothing read the type; with the spec as the authority and GLSL
failing closed by capability whatever the element, it bought nothing, so `texture_multisampled_2d<u32>`
is admitted.

**A plain read of a depth texture, at last, where it is safe.** §34 deferred plain reads of the
other depth textures because GLSL's fused sampler type is decided by the read. A multisampled
depth texture never reaches GLSL, so the reason does not arise and `textureLoad` on it is
admitted; the separate-samplers capability the others need stays a later item.

**What the host is told.** Both twins reflect `textureDim: '2d-ms'`, the depth one with
`textureDepth: true`. The CPU twins: a sample is opaque black, a depth sample the far plane, the
count 1 and the size 1×1, so a resolve that divides by the count stays finite.
`examples/gallery/msaa-resolve/msaa-resolve.shade.ts` is the gate's evidence on the Tint half.

## 38. What may differ by driver: the determinism report

WGSL gives every floating-point operation an accuracy (§15.7.4 of the spec). `x + y`, `x * y`,
`abs`, `floor`, `min` and `clamp` are correctly rounded: one answer, on every driver. `sin` is
allowed an absolute error, `exp` and `/` a number of ULP, `pow` and `mix` are "inherited from" a
formula the driver may reassociate or fuse (§15.7.5), and a derivative or `determinant` has no
bound at all. Only the first group is the same everywhere. The rest is the room two conforming
drivers have to disagree in, and the room a GPU result has to differ from the CPU oracle.

`compile()` returns that room as a list. `determinism` names every operation in the module
that may differ, with the spec's bound in words, how many times it occurs and where, in order
of first appearance:

```ts
"use typeshade";

interface Color {
  color: vec4;
}

@fragment
export function fs(uv: location<0, vec2>): Color {
  const wave: f32 = sin(uv.x * 6.2831) * 0.5 + 0.5;
  return { color: vec4(wave, uv.y, 0.5, 1.) };
}
```

```ts
import { compile } from 'typeshade';

const { determinism } = compile(source);
// [{ op: 'sin', elem: 'f32', kind: 'absolute',
//    accuracy: '2^-11 absolute error for x in [-π, π]', count: 1, where: ['fs'] }]
```

The determinism report is two lists. `compile().determinism` lists the operations of a module. A host
member has no expression in a module, so `hostDeterminism` lists the host members of
`typeshade/runtime` whose result differs by tier on some input (change 0193). It is a table that a
person writes and a test holds, and the root `typeshade` exports it with its row type
`HostDeterminismEntry`. A row has `id`, `kind` (`target`: a rule settles the answer, and one tier
answers differently on some input), `member`, `input`, `tiers` (what `webgpu`, `cpu` and `webgl2` do),
an optional `note` and `status` (`held` where a test shows the behaviour, `open` where only a real
device can show it). The one row is the record of an indirect draw whose first instance is not 0 (§69):

```ts
import { hostDeterminism } from 'typeshade';

hostDeterminism.find((row) => row.id === 'draw-indirect-first-instance');
// { id: 'draw-indirect-first-instance', kind: 'target',
//   member: 'RenderPass.draw, RenderPipeline.draw',
//   input: 'geometry.indirect, a record whose first instance is not 0',
//   tiers: { webgpu: 'draws nothing without the device feature indirect-first-instance; …',
//            cpu: 'draws the first instance', webgl2: 'draws the first instance' },
//   note: 'WebGPU gives the host no way to see the record, so the runtime cannot refuse it.',
//   status: 'open' }
```

The subgroup variant of a kernel function's loop (§65, change 0119) adds no row: the runtime
selects it only for an operator whose result has one value in every order, so the `order` row of
an `f32` sum or product, which keeps the tree in every text, is the only row a reduction has.

The multiply, the scale and the offset are correctly rounded and do not appear; `sin` does, with
the bound the spec gives it. An empty list means every operation in the module has one answer on
its own. A GPU result and the oracle can then differ by the oracle's own rounding, and by a chain
of operations the driver groups otherwise (below), never by one operation's answer.

"One answer" is the report's assumption, stated once. WGSL fixes no rounding mode, so a
correctly rounded result may be either neighbour of the exact value, and any operation may
flush a subnormal to zero. Every shipping driver rounds to nearest even, so the report counts a
correctly rounded result as one value and leaves the subnormal corners alone.

**Regrouping.** The report reads one operation at a time, and WGSL lets a driver change more than
one: "An implementation may reassociate operations" (§15.7.5), with no condition, and it may fuse
them where the result is at least as accurate. A chain of correctly rounded operations is a
formula the driver may regroup, and under cancellation the difference has no bound. Measured on
Chromium's WebGPU (SwiftShader), with `x = 2.0` read from a storage buffer (issue #378):

| WGSL                | `f32`, as written  | WebGPU                                          |
| ------------------- | ------------------ | ----------------------------------------------- |
| `3.5 + (0.001 - x)` | 1.5010000467300415 | 1.500999927520752, which is `(3.5 + 0.001) - x` |
| `(x + 1e8) - 1e8`   | 0                  | 2                                               |

That driver grouped the two constants together, and computed an expression over run-time values
as written. The report does not list a chain: nearly every float expression in a shader is one,
and a list of them would stop naming the operation to look at. A result that must not depend on
the grouping is computed in integers, or in values no step rounds.

**An index out of range.** WGSL lets a GPU give one of several values for a read past the end of an
array, a vector or a matrix, and lets it drop a write there or put it in another element. The CPU
oracle and the CPU tier give one answer (change 0042):

| Access at a run-time index `i` out of range | On the CPU                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| a read of an array, a vector or a matrix    | the last element, or the last column: `xs[i]` is `xs[2]` for `i` 5 of 3 elements |
| a read at a negative index, `i` of -1       | the last element, since the index counts as an unsigned number                  |
| a read of an array with no element          | the zero value of the element type                                              |
| a write, `xs[i] = v` or `ps[i].x = v`       | dropped                                                                         |

The report has no row for such an access, since the compiler does not know a run-time index. A
constant index is `TS8016` where it is negative, or where the length is known (a vector, a matrix,
an `array<T, N>`) and the index is not below it. In a host call on the CPU tier, an array that a kernel
function makes and grows throws a `RangeError` for a read at or past its length and for a write
past it (§65).

**The kinds.** `kind` says why an entry is there, and `accuracy` says how far it may go:

| `kind`      | What it covers                                                                                                                             | Examples                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ulp`       | a bound in units in the last place                                                                                                         | `/` (2.5 ULP), `exp`, `exp2`, `atan`, `atan2`, `inverseSqrt`, `unpack4x8unorm`                                                            |
| `absolute`  | an absolute error bound over an interval, or the worse of one and an inherited formula                                                     | `sin`, `cos`, `log`, `log2`, `asin`, `acos`, `tanh`                                                                                       |
| `inherited` | defined by a formula the driver may evaluate any way at least as accurate, reassociated or fused                                           | `pow`, `sqrt`, `tan`, `mix`, `smoothstep`, `fract`, `length`, `normalize`, `dot`, `cross`, `fma`, `mod`, `%`, `degrees`, `radians`, `mat * vec`, `mat * mat` |
| `unbounded` | the spec asks only for a pragmatically useful result                                                                                       | `dpdx`, `dpdy`, `fwidth` and their coarse and fine forms, `determinant`                                                                   |
| `filtered`  | a texture read whose footprint, filtering and level of detail selection are implementation-defined                                         | every `textureSample*`, the comparison forms included, and `textureGather`, whose four texels the footprint selects                       |
| `target`    | one answer on WGSL, but the GLSL ES 3.00 spelling may answer differently on some input                                                     | the four packs — `pack4x8unorm`, `pack4x8snorm`, `pack2x16unorm`, `pack2x16snorm` — at an exact half; the four `quantizeToF16` widths     |
| `emulated`  | an `f64` operation: f32 pairs whose error terms hold while the driver neither reassociates nor fuses them                                  | every arithmetic operator, `floor`, `ceil`, `round`, `trunc`, `Math.cbrt`, `Math.expm1`, `Math.log10`, `Math.log1p`, and every bounded builtin on `f64`, `vecNf64` and `matNf64` |
| `order`     | a floating-point reduction of a kernel function's loop (§65): one answer on every tier, the tree of Rule 7.2, which is not the loop's sequential order | `s += x` and `s *= x` on `f32` or `f64`, listed under the kernel function after its own operations                                          |
| `order`     | an `f32` scatter with `+=` at a computed index (§65): one answer on the CPU tier, the tree of Rule 7.2 over the iterations; no GPU tier lowers it yet, so the answer holds only where it runs | `g[idx[i]] += x[i]` on an `f32` parameter array, listed under the kernel function after its own operations                                                     |

**`smoothstep` with equal edges.** `smoothstep` is `inherited` from `t * t * (3 - 2 * t)`,
`t = clamp((x - edge0) / (edge1 - edge0), 0, 1)`. With `edge0` equal to `edge1` the formula divides
by zero, so for `f32` operands the compiler fixes the value on every target and on the CPU oracle:
1 where `x` is above the edge, and 0 elsewhere (Rule 11.27). The `note` of the row of `smoothstep` says so.

**What is not listed.** Integer arithmetic, comparisons and the bit builtins, which have a correct
result. A reduction by `min` or `max`, or on integers, which is exact in any order, and one in a
loop that stays on the CPU, which runs in the loop's order. `+`, `-` and the component-wise `*` on `f32`, which are correctly rounded; a matrix
product is a sum of products and is listed. `abs`, `floor`, `ceil`, `trunc`, `round`, `sign`,
`min`, `max`, `clamp`, `saturate` and `step`, the builtins the optimizer folds at compile time
because they have one answer (issue #73). `fract` is not among them: the spec words it as
inherited from `x - floor(x)` and says `fract` of a tiny negative may be 1.0, so it is listed. The
casts and `unpack2x16float`, which are correctly rounded on both targets. `pack2x16float` is correctly rounded for an input in the range of a 16-bit float. For an input outside that range WGSL leaves the result indeterminate, so the oracle's value and a device's value may differ. Texel
fetches (`textureLoad`), sizes, stores and atomics. A call to one of the module's own helpers is
not listed itself; its body is, under the helper's name. A `raw` statement is opaque WGSL and is
not read.

**One row per operation and float.** `sin` on `f32` and `sin` on `f64` are two rows, since the
second is an emulation with its own reason to differ. `where` names the module constants, module
variables and functions whose initializer or body holds the operation, in declaration order, each
once; `count` is the number of occurrences over all of them.

**The two targets.** GLSL ES 3.00 (§4.5.1) bounds the arithmetic operators, `a * b + c`, `pow`,
`exp`, `exp2`, `log`, `log2`, `sqrt`, `inversesqrt` and the explicit conversions with the numbers
WGSL gives them, lets every builtin it defines by an equation (the geometric and common
functions) inherit those bounds, and leaves the trigonometric functions, `determinant` and the
derivatives with undefined precision. So an `inherited` row means the same on both targets, and
an `absolute`, `ulp` or `unbounded` row is bounded by the driver alone on GLSL; the words in
`accuracy` are WGSL's. Where the GLSL spelling matters the row says so in `note`: `fma` has no
fused form on GLSL ES 3.00 and is emitted as `a * b + c`, which that spec lets be one fused or two
correctly rounded operations, the same room WGSL leaves `fma`; `mod` is spelled
`x - y * floor(x / y)` on WGSL and `mod(x, y)` on GLSL, both inheriting from that formula. A
`target` row is the case where the two can part on an input WGSL settles. The four packs are
there for the same tie, reached two ways: `pack2x16unorm` and `pack2x16snorm` are native GLSL
builtins defined with `round()`, whose exact half goes in an implementation-chosen direction,
while `pack4x8unorm` and `pack4x8snorm` have no GLSL form at all and are hand-inlined as
`floor(0.5 + x)` — the rule WGSL itself states — against a driver measured to round that same
half to even. `quantizeToF16` is a `packHalf2x16` round trip on GLSL and parts on a binary16
half, on a magnitude past the largest finite binary16 and on one below the smallest normal.
`ldexp` was a `target` row and is not one any more: its GLSL scale is now built in two halves,
and a sweep of all 278 legal exponents against a WGSL driver found no disagreement.

`pow` (`a ** b` and `Math.pow`) is an `inherited` row with a `note`, because its special pairs
part from the oracle. The CPU tiers give ECMA-262's table: `(-2) ** 3` is -8, `1 ** Infinity`
is NaN, `NaN ** 0` is 1, `(-0) ** 3` is -0 and `(-0) ** -1` is -Infinity. WGSL leaves x < 0,
x = 1 with an infinite y and an infinite x with y = 0 outside its domain, and GLSL ES 3.00
leaves x < 0, and x = 0 with y <= 0, undefined. Inside WGSL's domain, the bound inherited from
exp2(y * log2(x)) does not hold an infinite result, and no target is held to the sign of a zero.
Measured on 2026-11-10 on Chromium 153.0.8010.12, Tint at run time and WebGL2 (ANGLE), both over
SwiftShader Vulkan, with the operands read from a buffer, eleven special pairs part (Amendment A4
of change 0042):

| Pair              | The CPU tiers (ECMA-262) | Tint and WebGL2 (SwiftShader) |
| ----------------- | ------------------------ | ----------------------------- |
| `(-2, 3)`         | -8                       | 8                             |
| `(-2, 0.5)`       | NaN                      | 1.4142138                     |
| `(1, Infinity)`, `(1, -Infinity)`, `(-1, Infinity)`, `(1, NaN)` | NaN | +Infinity |
| `(Infinity, 0)`   | 1                        | +Infinity                     |
| `(-0, 3)`         | -0                       | +0                            |
| `(0, -1)`         | +Infinity                | 2^127                         |
| `(-0, -1)`        | -Infinity                | 2^127                         |
| `(-Infinity, 3)`  | -Infinity                | +Infinity                     |

`(-2, 2)`, `(0, 0)`, `(NaN, 0)`, `(-0, 2)`, `(-0, -2)` and `(Infinity, -1)` agreed. `(2, 0.5)`
gave 1.4142138, 2 ULP from ECMAScript: an accuracy point inside the bound WGSL inherits, not a
special pair. A constant `**` that Tint's constant evaluator refuses, x < 0 or x = 0 with y <= 0,
is refused by the front end first (TS8003).

**One operation at a time.** `accuracyOf(op)` answers for a single builtin id, operator or matrix
product: `{ kind: 'exact' }` when there is one answer on both targets, otherwise the kind and
bound the report would list. It answers for every id the compiler can emit; the test suite walks
the intrinsic tables and fails on a new builtin that has not been placed in one column or the
other.

The list is the input to the divergence report of roadmap item 19: when a GPU result and the
oracle disagree, the operations here, and a chain the driver regrouped, are where the spec allows
it, and everything else is a bug in one of the two.

## 39. `f64`: the emulated double

Neither target has a 64-bit float. `f64` is an *emulated* double: a pair of `f32` words whose
sum is the value, and a library of error-free transforms over that pair. The type is yours to
write; a pass rewrites every `f64` into `vec2<f32>` plus `df64_*` calls before any backend sees
one, so WGSL and GLSL ES 3.00 both receive ordinary `f32` code and the CPU oracle evaluates the
same program as a JavaScript double, which *is* an IEEE binary64.

What that buys is significand, not range: about 48 bits against `f32`'s 24. A world coordinate
near 10⁷ has an `f32` ulp of 1, so `fract(x)` there is a constant and the detail is gone;
the same expression on an `f64` keeps it. `examples/gallery/fp64-lane-stripes/fp64-lane-stripes.shade.ts` draws both
halves side by side.

```ts
"use typeshade";

class Uniforms {
  origin: f64;   // one vec2<f32> slot; the host writes the two words
  span: f32;
}
declare const u: uniform<Uniforms>;

export function stripes(t: f32): f64 {
  const stripe: f64 = 0.125;       // a literal in a DECLARED f64 position keeps the double
  const world = u.origin * 2.5;    // a literal beside an f64 is lifted to an f64 literal
  const swept = world + u.span * t; // an f32 beside an f64 widens exactly, as vec2<f32>(x, 0.)
  return fract(swept / stripe);
}
```

A written number becomes an `f64` wherever a double is declared for it or stands beside it: a
declaration, a parameter, a field, a return, the other side of an operator, an argument of a
builtin or of a constructor of doubles, the other arm of a conditional or of `select`, and an
element of a list that holds a double. `f64(0.1)` says it explicitly and is left alone; it
carries the whole double too (the cast folds a literal argument at full precision), so the two
spellings emit the same pair. What the retype buys is that the natural one compiles:
`const k: f64 = 0.1` used to be a type mismatch, `f64` against the `f32` every bare literal
lowers to, and the only way to write an f64 constant was the explicit cast.

An expression of written numbers is read in the same way, each number in it as a double: a sign,
an operator, a conditional and a math builtin may join them. So `const r: f64 = sqrt(2) / 2`,
`x * sin(0.1)` and `f64(1 / 3)` give what JavaScript gives, to the precision below. The compiler
computes such an expression, and one that reads a module constant or a `const` of written numbers,
so the shader holds the pair: `x * (Math.PI / 180.)` is one product. An expression that has no
finite pair is computed when the shader runs. So is one that reads the counter of a `for` whose
header writes no type, which counts as a written number here (§17): each part of `x + i * 0.1` is a
double.

A `const` of written numbers, constants of `Math` and `TAU` keeps the double for each `f64` that reads
it (§12): with `const DEG = Math.PI / 180`, `x * DEG` is the same product. A `const` that says no
type is an `f32` where it calls a builtin, raises to a power or chooses by a condition, as
`const R = sqrt(2.)`, `const Q = Math.PI ** 2` and `const d = near ? 0.1 : 0.2` do.
`const R: f64 = sqrt(2.)` keeps the double.

A number in `f32(…)` is an `f32`. The call says which precision it means, so `f64(f32(0.1))`
widens that `f32` exactly, to the pair `(0.10000000149011612, 0.0)`, as `s * f32(0.1)` widens it
beside an `f64`.

**Widening.** An `f32` beside an `f64` widens, and the widening is exact. The `f32` may stand on
either side of an operator (`%` and `**` included), in any argument of a math builtin, and beside a
vector or a matrix of doubles: `v * x`, `min(x, a)`, `m * x`. The counter of a `for` whose header
writes no type widens in the same places, as `f64(i)` (§17). Only a scalar widens, and three places
keep the explicit conversion. Each is refused without it (Rule 5.3):

- a vector or a matrix of `f32` beside a double, or beside a vector or a matrix of doubles: write
  `vec3f64(v) * a`, `mat3<f64>(m) * w`;
- a typed `f32` where a double is declared, such as a variable, a field, a parameter, a return or a
  component of a constructor: write `f64(x)`;
- a typed `f32` as one arm of `?:`, `??` or `select` whose other arm is a double: write `f64(x)`.

A double goes into the place of an `f32` through a conversion too: `f32(a)`, `vec3(w)`, `mat3(n)`. The
refusal of an operator, an assignment or a declaration names the conversion of a number, or of a
vector or a matrix of numbers, where one compiles:

```
Type mismatch: cannot * mat3x3 and f64. A matrix of f32 is not widened to a matrix of doubles; convert it with mat3x3<f64>(x).
Type mismatch: cannot let/const r f32 and f64. A double is not narrowed to an f32; convert the value with f32(x).
```

**Conversions.** `f64(x)` takes an `f32`, an `i32`, a `u32` or a `bool`, each without rounding,
and `f64()` is zero. The way back is `f32(a)`, which rounds, `i32(a)` and `u32(a)`, which truncate
toward zero, and `bool(a)`. A value that the integer cannot hold has no promised result, as with
an `f32` (§45). A vector and a matrix convert each component in the same way, in both directions:
`vec3f64(v)`, `vec3(w)`, `vec3i(w)`, `mat3<f64>(m)`, `mat3(n)`.

**Module constants.** An `f64` constant can also stand outside a function (Rule 6.3, change
0123). `const TAU: f64 = 2 * Math.PI` keeps the double for the CPU and emits a literal pair on
the GPU. Arithmetic and builtin calls fold at compile time; no `df64_*` call remains in a module
initializer. A vector, a matrix, a list and a struct of doubles fold in the same way, component
by component. Section 12 specifies the explicit `f32` boundaries, the recorded value used for an
earlier constant, and the finite-pair range check. Namespace constants and unwritten static
fields use the same rule.

**Vectors.** `vec2f64`, `vec3f64` and `vec4f64` are vectors of doubles. They swizzle and index
like any other vector, also with an index that only the shader knows. A lane, an element and a
swizzle of distinct lanes are places too:

```ts
export function lanes(p: vec3f64, i: i32, a: f64): vec3 {
  let q = p;
  q.x = p[1] + a;       // a lane is an f64, read and written
  q[i] *= 0.1;          // an index of run time
  q.yz = q.zy;          // a swizzle, on either side
  return vec3(q);       // the per-lane narrow
}
```

`length`, `distance` and `dot` on a vector of doubles are an `f64`, not an `f32`, and so is
`determinant` on a matrix of them.

**What is emulated.** An `f64` takes every operation that its `f32` form takes, with the same
spelling, and gives an `f64`:

| shape | operations |
| --- | --- |
| `f64` and `vecN<f64>` | `+ - * / %` and their compound assignments, `**`, unary `-`, the six comparisons, `++` and `--` on a scalar or a lane, `select` and `?:` |
| `f64` and `vecN<f64>` | `abs`, `acos`, `acosh`, `asin`, `asinh`, `atan`, `atan(y, x)`, `atanh`, `ceil`, `clamp`, `cos`, `cosh`, `degrees`, `exp`, `exp2`, `floor`, `fma`, `fract`, `inverseSqrt`, `ldexp`, `log`, `log2`, `max`, `min`, `mix`, `mod`, `radians`, `round`, `saturate`, `sign`, `sin`, `sinh`, `smoothstep`, `sqrt`, `step`, `tan`, `tanh`, `trunc` |
| `f64` | each member of `Math` that an `f32` takes, `Math.cbrt`, `Math.expm1`, `Math.hypot`, `Math.log10` and `Math.log1p` among them; `Math.fround(a)` is `f32(a)` |
| `vecN<f64>` | `dot`, `length`, `distance`, `normalize`, `reflect`, `refract`, `faceForward`, and `cross` on a `vec3f64` |
| `array<f64, N>` | the methods of an array (§63), the three searches among them |
| `matNxN<f64>` | `+`, `-`, the products with a matrix, a vector and a scalar, `+=` and `-=` by a matrix, `*=` by a matrix and by a scalar, `transpose`, `determinant`, and a column or an element read and written (§40) |
| in a fragment entry | `dpdx`, `dpdy`, `fwidth` and their coarse and fine forms |
| in a compute entry | `workgroupUniformLoad`, and an array of doubles in workgroup memory |

`%` is TypeScript's remainder, with the sign of the dividend, and `mod` is the floor modulo, with
the sign of the divisor. Both need the whole part of the quotient. Past a quotient of 2⁴⁶ the
pair does not hold it, and the result is 0. `round` is WGSL's: the nearest integer with ties
going to the **even** one, which is what the CPU oracle answers.

**What is refused.** Convert the operand first, with `f32(a)` or `u32(a)`, where that value is the
one you mean:

- An operation on the bits of a value: `&`, `|`, `^`, `~`, the shifts, `bitcast`, the `pack…`
  functions and `quantizeToF16`. The bits of a pair are not the bits of a double.
- An argument that is an `f32` by its declaration: a mip level, a sampling bias, a comparison's
  reference depth, the seed of `random`. A conversion between two types is written (Rule 5.3).
- What an `f32` does not take either: `a + n` and `a ** n` with an integer `n`, `v ** a` with a
  scalar, `-m` and `m / s` on a matrix.

```
Bitwise "&" needs i32 or u32 operands, got f64. Convert first, e.g. u32(a) & u32(b).

textureSampleLevel level must be an f32; got f64. Write f32(x).
```

**What is not supported yet.** Each of these has one meaning, and the compiler does not give it that
meaning yet (OD-9, OD-12). `docs/gap-register.md` §3.10 has the work that each one needs:

- a matrix of doubles that is not square (Rule 4.8, §40);
- an `override` of a double (§15), and a subgroup operation on one (§77);
- an array of doubles that a kernel function makes and returns (Rule 8.23, §65);
- a double in the struct of an entry, and a vertex attribute of more than one double (below);
- a scalar module constant with no finite value, such as `f64(1) / f64(0)` (§22) or `sqrt(-1.)`;
- a host value for a `uniform`, a `storage` binding or a `Buffer` that holds a matrix of doubles
  (§64, §67). A kernel function that takes such a matrix runs on the CPU tier (§65);
- a loop of a kernel function that writes an `array<f64>`, on WebGL2: the call runs on the CPU tier
  (§65);
- `grad` with respect to a double, and a derivative that reaches the result through one. A double
  that feeds only a comparison, an integer or a step function is taken.

**Across an entry boundary.** A double cannot be a varying. A `location<n, T>` field interpolates
each of its two `f32` words on its own, and the interpolation of the words is not the
interpolation of the double they encode, so the compiler refuses an `f64` on an entry's
`location<n, T>` parameter, on an IO struct field and on an entry's return:

```
Parameter "p" carries f64: an emulated double is a pair of f32 words, and a @location
varying interpolates each word on its own, which is not the interpolation of the double.
Narrow it with f32(x), or compute the double in the stage that needs it — a uniform or
storage binding carries an f64 and every stage can read one.
```

Both remedies are ordinary. There is **no author-facing way to split a double into its words
and rebuild it**, and that is deliberate: the two `f32` words are the emulation's business, not
the language's, and a program written against them would be written against an implementation
detail. A double two stages need is read in each of them — a uniform or a storage binding
carries an `f64` and every stage can see one — or narrowed to an `f32` at the boundary when
`f32` is enough for what crosses it.

The one location an `f64` may sit on is a **vertex** input, which is a buffer read rather
than a varying: the pair fits the single slot the attribute already is. A `vec3f64` attribute
would need two slots and is refused.

(Carrying the words as two `@interpolate(flat)` varyings and rebuilding them transparently
would be exact, since flat interpolation does no blending. It is not done: a double silently
made flat would change what the program draws with nothing in the source to point at.
`interpolate: "flat"` is an author option now (§53), but an `f64` varying is refused with it
as without it; admitting the flat case is an open item.)

**The guard.** A module that uses the emulation gets a `_fp64` binding injected at lowering: a
1×1 `texture_2d<f32>` the host must fill with `1.0`. It is what stops a driver's fast-math from
algebraically cancelling the error-free transforms — the pair only works because the compiler is
not allowed to "simplify" `(a + b) - a`, and a value read from a texture is one it cannot fold
through. `reflect()` reports it like any other binding, group and slot included, so bind what
reflection lists and the guard is covered; a host that skipped it got a WebGPU validation error
or, on WebGL2, a silently wrong picture.

Each function that does `f64` arithmetic reads that texel once, into a `let` at the top of its
body, and hands it to the emulation as a parameter, so a loop reads it before it starts and not
on every iteration. It stays a runtime read: nothing in the emitted source says it is `1.0`, and
a guard the compiler could see through would guard nothing. On GLSL ES 3.00 the texture is
declared `uniform highp sampler2D _fp64;`. That specification gives `sampler2D` a default
precision of `lowp` in both stages, and a texel fetch returns its sampler's precision; `1.0` is
exact at `lowp`, so the qualifier changes no value today, and it is what keeps the read exact
under a host preamble that lowers the default.

**The flavor, and the choice at run time.** The lowering has two flavors (§69). The `'float'`
flavor computes the error terms in `f32` arithmetic and binds the guard above. The `'integer'`
flavor computes the digits of each sum, product, quotient, root and dot product in integers, and
rounds them once into the pair. A fast-math compiler cannot reassociate integer arithmetic, so
that flavor binds no guard. Apple's Metal compiler collapses the float flavor's terms on the
device, so `recommendFp64Flavor(signals)` names `'integer'` for any Apple signal (a WebGPU
adapter's `info`, a WebGL2 renderer string, the user agent) and `'float'` elsewhere. A module the
Vite plugin builds carries both lowerings when it emulates `f64` (§64), and the owner of a call
picks one at run time: `createDevice({ fp64Flavor })` for a device, `configure({ fp64Flavor })`
for the default owner (§65). Both default to `'auto'`: actual device signals select `'integer'`
on Apple or Metal and `'float'` elsewhere. CPU selects `'float'`. Missing GPU signals retain
the float fallback; they do not prove precision on unidentified hardware. `recommendFp64Flavor`,
`isAppleGpu` and `Fp64FlavorSignals` are exported from `typeshade` and from `typeshade/runtime`.
The WebGL2 tier runs the `'float'` flavor whatever the choice is, so on an Apple GPU a draw and a
`@compute` entry keep about the precision of an `f32` there. A kernel call goes on to the CPU tier
instead (§65).

**Accuracy.** Both flavors keep the same bounds, and the tests hold each form to them
(`src/core/testing/f64-forms/`):

- A sum, a difference, a product, a quotient and a root that is a whole number of up to 46 bits
  is exact. `floor(a / b)` of two whole numbers of that size is therefore the number that TypeScript
  gives.
- `floor`, `ceil`, `round`, `trunc`, `min`, `max`, `clamp`, `step`, `sign`, `abs`, a comparison and
  a conversion are exact for every value.
- `+ - * /`, `sqrt` and the other builtins of a scalar are right to 44 bits or more, `pow` and `**`
  to 39. `sin` and `cos` have an absolute error of at most 2⁻⁴⁵, for an argument of any size. `tan`
  is their quotient, so it has fewer digits close to a zero or a pole.
- An operation that adds terms (`dot`, `mix`, `mod`, `distance`, `reflect`, a product of matrices,
  `determinant`, a sum with a product in it such as `a * b + c`) keeps its bits relative to its
  largest term. Where the terms cancel, the result has fewer digits, as it has in a double.

The bounds hold on a device whose own `/`, `sqrt` and `inverseSqrt` are as far off as WGSL allows
(§15.7.4: 2.5 units in the last place for a quotient, 2 for `inverseSqrt`, and for `sqrt` what the
two give together). The tests run each form of a scalar and of a vector on such a device.

**What the 48 bits rest on.** On the `'float'` flavor the pair keeps its extra bits only while
every `f32` `+`, `-` and `*` inside the error-free transforms rounds to nearest, ties to even.
Under any other rounding a two-sum or a split leaves an error term that is not the exact residual.
That is hardware practice, not a promise either target's specification makes: GLSL ES 3.00
(§4.5.1) calls those three operations correctly rounded but leaves the rounding mode undefined and
lets any operation flush a subnormal to zero, and WGSL fixes no rounding mode either (§38). Every
shipping GPU rounds `f32` addition, subtraction and multiplication to nearest even, and the
48-bit figure is stated on that basis.

The `'integer'` flavor rests on one operation: the conversion of an `i32` that an `f32` cannot hold.
It has to give the nearest `f32`, ties to even. Metal does so, also under its fast math (Metal
Shading Language Specification, sections 2.23 and 8.6). WGSL lets a device give either neighbour
(§15.7.4). On such a device the two words of a result can overlap, and a comparison, which reads
the first word before the second, can be wrong for two values that differ in their last bits only.

**The range.** An operation gives its result to the precision of the pair where the exact result
fits an `f32`, however large the operands are (#2678). The float flavor scales its operands by a
power of two where a step could overflow (`src/core/fp64/df64-lib/range.ts`), and the integer
flavor keeps the exponent apart from the digits. These limits stay:

- A sum or a product within one `f32` step of the largest `f32` may be an infinity, since the first
  word is rounded before the second one corrects it. A quotient there is right to the precision of
  the pair.
- On the float flavor each product and each partial sum inside `dot` and inside a matrix multiply
  is a result of its own, so it has to fit. The integer flavor adds the exact products and rounds
  once, so only the result has to fit.
- A builtin that is made of several operations takes each of them as a result of its own, as an
  expression does: the product in `fma`, the two differences in `smoothstep`, the products in
  `cross`, `reflect`, `refract` and `determinant`.
- On the float flavor a sum or a difference with the largest `f32` itself as an operand can keep
  the bits of an `f32` only: the two-sum rounds that operand again (#2810). One step below it the
  result has the precision of the pair.
- A word below the smallest normal `f32`, 2⁻¹²⁶, counts as 0 on a device that flushes subnormals,
  and in a product on the integer flavor. An operand or a result above about 2⁻⁷⁸ loses nothing by
  it. One below about 2⁻¹⁰² keeps its high word only, and a subnormal one is 0.

**Past the range.** A result past the largest `f32` is an infinity on both flavors, as `Math.fround`
gives it for the double, and two of them compare equal whatever made them. A later operation reads
the infinity as TypeScript does (`1 / Infinity` is 0, `Infinity - Infinity` is NaN). These results
differ from TypeScript:

- Most operations give `+0` where TypeScript gives `-0`. So `1 / (a * b)` is `Infinity` for `a = 0`
  and `b = -3`, and `Math.atan2(a * b, -1.)` is π. The float flavor does not read the sign of a zero
  operand either: `x / -0` is `x / 0` there.
- `min`, `max`, `clamp` and `saturate` of a NaN can give the other operand.
- `(-Infinity) ** y` is NaN where `y` is not whole.
- `Math.hypot` of an infinity and a NaN is NaN, as it is for an `f32`.

WGSL guarantees none of this: it lets an implementation give any value where a computation makes an
infinity (WGSL §15.7.2).

## 40. Matrices: every `matCxR`

A matrix is `cols` columns of `rows` components, column-major, which is what both targets are.
All nine shapes of `C, R ∈ {2, 3, 4}` are types, spelled `matCxR`. Each one also answers to
WGSL's predeclared alias `matCxRf` (`mat2x2f`, `mat4x3f`, …), as `vec3` answers to `vec3f`, and a
square one also answers to `matN`. The three spellings are one type, and each is a constructor
too:

```ts
"use typeshade";

export function shapes(a: mat3, b: mat2x3, c: mat4x3): vec3 {
  //  mat3   = mat3x3   3 columns of 3
  //  mat2x3           2 columns of 3
  //  mat4x3           4 columns of 3
  const d: mat2x3f = b;  // mat2x3f = mat2x3, WGSL's alias
  return a[0] + d[1] + c[3];
}
```

`m[j]` is **column j**, a `vecR` — not row j, and not one component. The two readings coincide
only on a square matrix, which is why it was worth saying once here.

**Constructors.** Four forms, and a matrix takes whichever one fits:

```ts
const fromColumns = mat3(vec3(1., 0., 0.), vec3(0., 1., 0.), vec3(0., 0., 1.));
const fromParts   = mat2x3(1., 2., 3., 4., 5., 6.);   // column by column
const zero        = mat2();
const truncated   = mat3(model);                       // the upper-left 3×3 of a mat4
```

Truncation is offered and widening is not: `mat3(m4)` is the normal matrix a renderer wants,
while `mat4(m3)` would have to invent a fourth column, and which one it should be is the
author's choice rather than the compiler's.

**Products.** The table is wgsl.txt:9960-9995, and GLSL ES 3.00 spells each one the same way:

| written | means | result |
| --- | --- | --- |
| `m * s`, `s * m` | component-wise scaling | the matrix's own type |
| `m * v` | the column-vector product, `matCxR * vecC` | `vecR` |
| `v * m` | the **row**-vector product, `vecR * matCxR`, which is `transpose(m) * v` | `vecC` |
| `a * b` | `matKxR * matCxK`, the shared dimension cancelling | `matCxR` |

`v * m` and `m * v` are different products, so the one you want is the one you write. A pair
whose dimensions do not meet is refused at the operator, naming both shapes and the rule. That
includes the pair easiest to write by accident, two matrices of **one non-square shape**: a
`mat2x3` has 2 columns and 3 rows, so `a * b` between two of them meets nothing, however alike
the two look.

```ts
export function bad(a: mat2x3, b: mat2x3): mat3 {
  return a * b;
  // Type mismatch: cannot * mat2x3 and mat2x3. WGSL's matrix product is
  // matKxR * matCxK -> matCxR: the left operand's 2 columns must meet the right operand's
  // 3 rows. transpose(b) turns this pair into one that meets.
}
```

**A matrix has `+`, `-` and `*` and nothing else.** `m / n` and `m % n` are refused, because
neither target defines them, and so are the compound spellings `m /= n` and `m %= n`.

**`*=` by a matrix.** `v *= m` is `v = v * m`, never `m * v`, and `a *= m` is `a = a * m`. Each is
accepted when the product has the target's type, so `m` is square: as many rows as the vector `v`
has components, or as many as the matrix `a` has columns. The target is a name, a swizzle of a
vector (`q.xz *= m`), a field or an element. Any other matrix of the same element type is refused
with `TS8003`, `Type mismatch: cannot *= vec3 and mat2x3. The product vec3 * mat2x3 is vec2. *= on
a vec3 takes a mat3x3.` `a *= s` with an `f32` `s` scales the matrix `a`, as `a = a * s` does. Each
form takes vectors, matrices and scalars of doubles in the same way.
A kernel loop that multiplies an outer variable by a matrix, or an outer matrix by a number, runs
on the CPU (§65).

**Builtins.** `transpose(m)` on a `matCxR` gives a `matRxC` — a different type unless the
matrix is square. `determinant(m)` takes a square matrix only, since a non-square one has
none; asking for it names that.

**`matCx2` in a uniform block is refused**, and it is the only shape that is. Measured on a
real WebGL2 driver and on Tint: std140 rounds every matrix column up to 16 bytes, while WGSL's
column stride is `AlignOf(vecR<f32>)` — 8 when the matrix has two rows and 16 otherwise. So a
`mat2x2`, `mat3x2` or `mat4x2` field would sit at different byte offsets on the two targets,
and so would every field after it:

```
TS8051 (error): "U.m" is in a uniform: mat2x2 in std140 is not supported — WGSL gives a
two-row matrix a column stride of 8 and GLSL std140 rounds every column to 16, so the two
targets would disagree on this field and every field after it; carry it as mat2x4
(measured: both targets stride 16) or as 2 vec2 fields.
```

The refusal is an error at the binding's declaration (Rule 4.8), so neither target is emitted,
for a compute-only module as for a render one; `reflect()` and the fn() EDSL's `wgslLayout`
throw the same sentence for a std140 layout.

It is refused rather than silently padded because padding would make the WGSL a module emits
disagree with the offsets `reflect()` reports for it, and keeping those two the same is the
whole job of the layout layer. Every other shape agrees byte for byte and needs no ceremony —
a `mat3` rides a uniform block as it is. Outside a uniform block, in a storage buffer, there is
no such rule and all nine shapes are admitted: std430 does not round a column up to a `vec4`,
so the two targets agree on every shape. (A three-row column is still padded from 12 bytes to
16 in both layouts, because that is `vec3`'s own alignment rather than std140's rounding.)

**Emulated doubles stay square.** `mat2<f64>`, `mat3<f64>` and `mat4<f64>` take the
constructors, the operators, the builtins and the reads and writes of the `f32` ones. A non-square
one is not supported yet: the fp64 pass has one `df64` body per dimension rather than per shape.
A matrix of `f32` beside one of doubles is converted by hand, `mat3<f64>(m)`. §39 has the rest of
the `f64` surface.

## 42. Every texture argument is checked before emit

> **On the section numbers.** They are handed out in BLOCKS, one block per branch in flight,
> the same way `src/compiler/ts/codes.ts` hands out diagnostic codes, so two sessions adding
> sections at once cannot claim one number twice. That leaves gaps: §41 and §56 to §61 are
> blocks no landed branch has spent, while §50 to §54 are lane D's and are in this document
> below, as are §55 and §62. A gap is never reused: a number a block did not spend stays unspent, so a
> cross-reference keeps pointing where it pointed.

A texture read has one texture argument and several plain ones, and WGSL types each of the plain
ones exactly. The coordinate of a sampled read is a normalised `f32`; the coordinate of a texel
fetch — `textureLoad` and `textureStore`, sampled or storage — is a whole texel, "`C` is `i32`,
or `u32`". A layer, a mip level and a sample index are integers. A `level`, a `bias` and a
`depth_ref` are `f32`. Both targets refuse the wrong one: Tint with "no matching call" about
generated code the author never wrote, a WebGL2 driver with "no matching overloaded function".

Only the WIDTH of a coordinate and a whole-number LITERAL used to be checked, so a VARIABLE of
the wrong type went through untouched:

<!-- doc-snippets: skip — the refusal this section is about; it is meant not to compile -->

```ts
"use typeshade";
declare const t: texture_2d<f32>;
declare const s: sampler;

@fragment
export function fs(p: builtin<"position">): vec4 {
  const l: i32 = 2;
  return textureSampleLevel(t, s, p.xy, l);
}
```

That emitted `textureSampleLevel(t, s, p.xy, 2)` with zero diagnostics. It is now one sentence
naming the cast to write:

```
textureSampleLevel level must be an f32; got i32. Write f32(l).
```

The same check covers the element kind of a coordinate, which nothing looked at:
`textureSample(t, s, vec2i(0, 0))` is `textureSample on a texture_2d<f32> takes an f32
coordinate; got vec2i.`, and `textureLoad(t, vec2(0., 0.), 0)` is `textureLoad on a
texture_2d<f32> takes an integer coordinate, an i32 or a u32; got vec2.` A storage texture
is checked like every other one, where its coordinate was previously left to nobody:
`textureStore(dst, vec3i(0, 0, 0), …)` on a `texture_storage_2d` is `takes a vec2 coordinate;
got vec3i.`

A bare number is still retargeted rather than refused, because a literal has no type of its own
on this surface: `textureSampleLevel(t, s, uv, 0)` emits `0.0`, `textureLoad(t, c, 0)` emits the
integer, and `textureStore(dstArr, at, 0, v)` spells its layer `0`. What changed is only the
case a cast fixes.

## 43. Which stage a texture read and an atomic belong to

Three rules of WGSL say where a call may stand, and all three are now checked at the entry, in
the author's file, with the call chain named:

| Rule | What it covers |
| --- | --- |
| fragment only | `textureSample` and `textureSampleBias` (the implicit level of detail needs the screen-space derivatives), `textureSampleCompare` (same, through a comparison sampler), and `dpdx` / `dpdy` / `fwidth` with their coarse and fine forms |
| fragment or compute | `textureStore`, ANY call touching a storage texture declared `"read_write"` — a read, a `textureDimensions`, a `textureNumLayers` — and every `atomic*` builtin |
| any stage | `textureSampleLevel`, `textureSampleGrad`, `textureSampleCompareLevel`, `textureLoad`, `textureGather` and every query |

The second row is not about the builtin but about the RESOURCE: a storage texture with write
access must not be reached from a vertex stage at all, so measuring or reading one there is
refused with writing it, while a `"read"` storage texture and every sampled fetch stay legal.
That is why it cannot be a list of names — `textureLoad` and `textureDimensions` are the ids a
sampled texture uses too — and why the argument's own type is what decides. (A `"write"` texture
is never read in any stage: `textureLoad` on one is refused by the access rule first, and says
so.)

<!-- doc-snippets: skip — the refusal this section is about; it is meant not to compile -->

```ts
"use typeshade";
declare const total: storage<atomic<u32>, "read_write">;

interface Clip {
  pos: builtin<"position">;
}

@vertex
export function vs(i: builtin<"vertex_index">): Clip {
  const n = atomicAdd(total, 1);
  return { pos: vec4(f32(n), 0., 0., 1.) };
}
```

```
"atomicAdd" is only valid in a fragment or compute shader; "vs" is a vertex entry. WGSL allows
an atomic built-in in a fragment or compute stage only.
```

A helper is never refused on its own — it is legal until something calls it from the wrong stage
— so the walk closes over the call graph and names the chain: `"bump" is reachable from the
vertex entry "vs"`.

There are two tables behind the first row, because there are two ways into the emitter: the
`"use typeshade"` front end reports at the entry, and the `fragment-only-builtin` lint reports at
emit for a module composed through the EDSL. Both ways of missing an id have happened —
`textureSample` on a `texture_cube_array` was in neither table and reached Tint, and
`textureSample` itself was in the lint and not the front end, so a vertex entry sampling a plain
2D texture was answered by the backend rather than by a sentence about the author's own file. A
test now holds the two equal and derives what they should contain from the intrinsic catalogue.

## 44. Packing, bitcast and the constructors WGSL spells

The IR and both backends have spelled the eight pack/unpack ids and the two `bitcast` ids since
the registry was written. Nothing on this surface could NAME them, so every one was
`Unknown function`. They are authorable now, with `quantizeToF16` and the 4x8 signed pair added
beside them:

| Written | WGSL | GLSL ES 3.00 |
| --- | --- | --- |
| `pack4x8unorm(v)`, `pack4x8snorm(v)` | the builtin | hand-inlined (ES 3.10 has the builtin, ES 3.00 does not) |
| `unpack4x8unorm(u)`, `unpack4x8snorm(u)` | the builtin | hand-inlined |
| `pack2x16float/unorm/snorm(v)` | the builtin | `packHalf2x16` / `packUnorm2x16` / `packSnorm2x16` |
| `unpack2x16float/unorm/snorm(u)` | the builtin | `unpackHalf2x16` / `unpackUnorm2x16` / `unpackSnorm2x16` |
| `bitcast<u32>(x)`, `bitcast<f32>(x)` | `bitcast<T>(x)` | `floatBitsToUint` / `uintBitsToFloat` |
| `bitcast<vec2u/vec3u/vec4u>(v)`, `bitcast<vec2/vec3/vec4>(v)` | `bitcast<vecN<T>>(v)` | `floatBitsToUint` / `uintBitsToFloat` on the vector |
| `quantizeToF16(x)` | the builtin | `unpackHalf2x16(packHalf2x16(...))`, two components at a time |

A pack takes exactly the vector its name says and yields a `u32`; an unpack takes a `u32` and
yields the vector. There is one overload each, and a wrong shape says so:
`pack4x8unorm takes a vec4; got vec2. WGSL gives it one overload, and GLSL ES 3.00
the same.` The bit pattern of an unpack may be written as
a bare number — `unpack2x16unorm(65536)` — because an integer literal is retargeted in every
integer position.

`bitcast` names its target as a TYPE ARGUMENT, as WGSL does. It reinterprets rather than
converts, and the two are easy to confuse, so the refusal says which is which:

```
bitcast<u32> reads the bits of an f32; got u32. A bitcast reinterprets 32 bits, it does not
convert: u32(x) is the conversion.
```

A vector target reads a vector of the other element type and the same width, each component as
the scalar form reads it, as WGSL's overload `bitcast<vecN<T>>(e: vecN<S>)` does (change 0044).
`bitcast<vec4u>(v)` takes a `vec4`, and `bitcast<vec4>(w)` takes a `vec4u`. GLSL ES 3.00's two
functions take a vector as they are. A vector of another width is the same refusal:
`bitcast<vec3u> reads the bits of a vec3; got vec4. A bitcast reinterprets 32 bits, it does not
convert: vec3u(x) is the conversion.` A target that is not one of the eight names them:
`bitcast needs the type to read the bits as: u32 or f32, or a vector of them, ...; got
bitcast<vec4i>.` The signed forms are not here yet.

An `f32` whose bits are a NaN or a subnormal has no portable `bitcast<u32>` (change 0045). WGSL
lets an implementation assume no NaN is present, which leaves the result indeterminate, and
lets a bit reinterpretation flush a subnormal (§15.7.2); GLSL ES 3.00 lets a driver flush any
denormal (§2.1.1). The CPU oracle holds an `f32` as a JavaScript number and gives a NaN back as
`0x7fc00000` on bun and node; SwiftShader's WebGPU and WebGL2 gave the bits back, measured
2026-10-05. A small integer is a subnormal `f32` pattern (`1u` is 1.4e-45), so an integer word
stored as the bits of an `f32` is not portable on any target. Declare the binding that carries
integer words as `storage<array<u32>>` or `storage<array<vec4u>>`: each is exact everywhere, and
GLSL reads it from an R32UI data texture. `accuracyOf('bitcastU32')` is `exact` with a `note`
that says so.

`quantizeToF16(x)` rounds to what an IEEE-754 binary16 holds and comes back as an `f32`, so a
shader can see the precision an f16 pipeline would give it without the `shader-f16` extension.
It takes an `f32` or a float vector, and on GLSL it is spelled ONE COMPONENT AT A TIME: pairing
two components into a single `packHalf2x16` was measured to let an overflowing component carry
into its neighbour, which WGSL's per-component builtin cannot do.

It is a `target` row in the determinism report (§38), and the report names three measured
divergences rather than one: at an exact half the GLSL round trip rounds to nearest even and the
WGSL driver moved; above the largest finite binary16 WGSL gives an infinity and the GLSL round
trip a NaN; below the smallest normal one the driver flushed to zero and the GLSL round trip
kept the subnormal. Both 4×8 packs are `target` rows too — writing WGSL's own `floor(0.5 + x)`
into the GLSL inline does not make the two agree, because the WGSL driver rounded the same tie
to even.

### The constructors

Three spellings WGSL has that this surface lacked:

```ts
const zero = vec3();               // the zero value: every component the element's zero
const ids = vec3<u32>(1, 2, 3);    // the element named as a type argument
const xs = array(1., 2., 3.);      // the element type and the count inferred
const stack = array<u32, 32>();    // the zero value of an array (change 0047)
```

`vec3<u32>(1, 2, 3)` is the one that mattered most, because it used to compile clean and build a
`vec3<f32>`: a program that asked for an unsigned vector silently got a float one, and a
following `f32(v.x)` looked like a cast while casting nothing. A short name already says its
element, so a second one that DISAGREES is a contradiction, while one that agrees is a synonym
and is taken:

```
vec3u<f32> names two element types; vec3u is already u32. Write vec3<f32> or vec3u.
```

The type-argument spelling takes scalar components, and the zero form. It is also a type:
`vec3<f32>`, `vec3<i32>` and `vec3<u32>`, written where a type stands, are the types `vec3`,
`vec3i` and `vec3u` in the compiler and in the editor alike (change 0155). The editor reads the
written type as the short name. Composing a vector out of
a shorter one, or converting a whole one, keeps the short name — `vec3i(v)`, not `vec3<i32>(v)` —
so that the editor and the compiler say the same thing about the same program: an ambient
parameter has to be a concrete type for the vector-arithmetic rule of §17 to read a shape off
it, and a conditional one there silences that rule on every call.

`array(...)` infers ONE element type from its elements, because an array has one; elements that
disagree are refused with the explicit form named, rather than a guess at which was meant. A
bare integer literal still lowers to an `f32` here, so `array(1, 2, 3)` is an `array<f32, 3>` —
the same type `const x = 1` gives.

`array<T, N>()` with no arguments is the zero value of the array, as WGSL's `T()` is (§17.1.1):
every element is its type's zero, a struct's and a matrix's included, and the compiler writes
them out as it writes `vec3()`, so `array<u32, 32>()` emits 32 `0u` on both targets. It is the
value change 0043's `TS8075` asks a local array to be declared with. A count other than `N` is
still `TS8019`. An array with no size has no zero value in WGSL, so `array<u32>()` is `TS8099`,
`array<u32>() has no zero value: an array with no size lives only in a storage binding, which the host fills. Give it a size: array<u32, 4>().`
An emulated `f64` element has its zero too: `array<f64, 2>()` and `vec2f64()`.

### `all` and `any` on a plain bool

Both builtins have a scalar overload in WGSL, and both return the argument. The ambient lib
always admitted it; the front end refused it, so the editor and the compiler disagreed about a
program WGSL defines. It is now lowered to the argument itself rather than to a call — a
one-component reduction is the value, and GLSL ES 3.00 has no `all(bool)` overload to emit.

`examples/gallery/packing-bitcast/packing-bitcast.shade.ts` runs all of this on both halves of the gate.

## 45. The two portable spellings that were not, and the scalar conversions

A builtin with no entry in the intrinsic registry is spelled the same on every target. That is
true of `abs` and `dot` for most of their forms and false for two, which the registry claimed
anyway. Measured on a WebGL2 driver, with a broken shader fed to the same instrument first:

| form | WGSL (Tint) | GLSL ES 3.00 (WebGL2) |
| --- | --- | --- |
| `abs` on a `u32` or a vector of them | accepts | **"no matching overloaded function found"** |
| `dot` on integer vectors, either signedness | accepts | **"no matching overloaded function found"** |
| `abs` on an `i32` or a vector of them | accepts | accepts |
| `dot` on float vectors | accepts | accepts |

So an unsigned `abs` is now the IDENTITY on GLSL — which is what it is, since an unsigned value
has no sign to take — and an integer `dot` becomes a `_idot` helper, one overload per vector
type the module uses. A helper rather than an inline sum, because an inline would splice both
arguments once per component, after every optimizer pass has run. The signed `abs` and the float
`dot` are untouched. `examples/gallery/integer-math/integer-math.shade.ts` is the gate witness: its GLSL half links
only because of this.

The choice is ONE rule, asked by both authoring surfaces. `"use typeshade"` lowers `abs(x)` from
source and the `fn()` node graph builds it directly, and a rule that lives in the front end only
leaves the other surface emitting the GLSL no driver takes. So the `fn()` builtins ask the same
function, and while they are there an integer `dot` gets the type its operands actually give:

```ts
import { fn, dot, abs, vec3iT, vec3uT } from 'typeshade/core/ir';

const sq = fn('sq', { v: vec3iT }, ({ v }) => dot(v, v)); //     -> i32, emits _idot on GLSL
const mag = fn('mag', { v: vec3uT }, ({ v }) => abs(v)); //      -> the operand itself on GLSL
```

`dot` used to be typed `f32` for every operand that was not an emulated double, so the integer
form returned a float the value never was — and it was unreachable through `tsc` in any case,
since the overloads admitted float vectors alone. Both are fixed together: the integer overloads
are there, and they return `i32` and `u32`.

### The scalar conversions

`u32(e)`, `i32(e)` and `f32(e)` take a SCALAR, and a FLOAT the target can hold:

```
u32(-1) is out of range: a u32 holds 0 to 4294967295, and the two targets compute different
values for a float that does not. Measured: u32(-1.) is 0 on WGSL and 4294967295 on GLSL ES
3.00, and u32(4.3e9) is 4294967295 there and 5032960 here. Clamp it first if you want one
answer, e.g. u32(clamp(x, 0., 4294967295.)).

f32() takes a scalar; got vec3. A vector is converted component-wise by its own
constructor, e.g. vec3(v).
```

Both used to go through. A bare `-1` is an `f32` on this surface, so `u32(-1)` emitted the FLOAT
conversion `u32(-1.0)` — a value the two targets define and define differently. `f32(vec3(...))`
is the sharper case: Tint refuses it outright, and a WebGL2 driver compiles `float(vec3)` and
silently takes `.x`. The two targets did not differ on a corner; they disagreed about whether
the program existed.

The refusal is for FLOATS only, and that is a measurement rather than a simplification.

### An integer conversion is a reinterpretation, not a range check

`u32(i)` on an `i32` — and `i32(u)` on a `u32` — is a bit reinterpretation. Both targets perform
it and both agree on the answer:

| spelling | WGSL (Tint) | GLSL ES 3.00 (WebGL2) |
| --- | --- | --- |
| `u32(-1i)` | accepts, 4294967295 | `uint(-1)` accepts, 4294967295 |
| `i32(4294967295u)` | accepts, -1 | `int(4294967295u)` accepts, -1 |
| `u32(-1)` | **"value -1 cannot be represented as 'u32'"** | `uint(-1)` accepts |

The last row is the whole problem, and it is about the SPELLING. An unsuffixed integer literal
in WGSL is an *abstract* integer, and an abstract integer has to be representable in whatever it
is converted to; with the `i` suffix it is a concrete `i32` and the conversion is the ordinary
reinterpretation. This backend writes `u32` literals with their `u` and `i32` literals with no
suffix at all, so once const propagation had substituted a negative `i32` constant into a
`u32()` call, the module Tint saw was the one it refuses — and nothing said so, because nothing
in the author's file said `-1`.

So the conversion is FOLDED rather than refused. The `u32(-1)` in question is the EMITTED one of
the table's last row — a spelling the backend produced, never one an author wrote, since a bare
`-1` in the source is an `f32` and `u32(-1)` there is the float refusal above. It becomes the
literal `4294967295u` instead, which is the value both targets compute and which needs no suffix
to say what it is:

```ts
const k: i32 = -1;
const bits = u32(k); // emits 4294967295u on WGSL and 4294967295u on GLSL ES 3.00
```

The fold wraps the way the hardware wraps, and that matters more than it sounds. The compile-time
folder used to work in doubles while the const-fold pass worked in 32-bit integers, so the two
disagreed about the same expression: `i32 100000 * 100000` is 1410065408 on both targets and
10000000000 in doubles, `u32 0 - 1` is 4294967295 there and -1 here, and `i32 1 / 2` is 0 there
and 0.5 here. Both now use one helper, so a rule that compares a compile-time value against what
the GPU will compute is comparing the same number.

A RUNTIME conversion is untouched:

```ts
let k: i32 = -1;
const bits = u32(k); // stays a conversion: bit-preserving on WGSL and on GLSL ES 3.00
```

A mutable binding has no compile-time value, so nothing folds and the call is emitted as
written. On the float side a local `const` now carries whatever the compile-time folder can
compute — a negated literal, an alias of another const, a `Math.floor(...)` — so the divergent
`u32(-1.)` is caught through a reference as well as when it is spelled out.

An emulated double is a scalar for this rule, so `f32(f64(x))` is the narrowing it has always
been. And an integer-written literal in a builtin that has no float form is typed `i32`, the way
WGSL materialises an AbstractInt:

```ts
const bits = countOneBits(5); // was "takes an i32 or u32 … got f32"
```

The arms of a conditional or a `select` written there are typed the same way, so
`countOneBits(far ? 1 : 0)` takes `i32` arms like `countOneBits(1)`, in every builtin that has no
float form (`countOneBits`, `countLeadingZeros`, `countTrailingZeros`, `reverseBits`,
`firstLeadingBit`, `firstTrailingBit`, and the value of `extractBits` and `insertBits`).
`countOneBits(5.)` and `countOneBits(far ? 1. : 0.)` keep their refusal: a float-written literal
has no integer meaning.

### What the oracle answers

`length(e)` and `distance(e1, e2)` have scalar overloads in WGSL, defined as `abs(e)` and
`abs(e1 - e2)`; both targets compile them, and the CPU oracle used to throw `v.reduce is not a
function` on a program the GPU ran. It answers now.

`abs(-2147483648)` on an `i32` is that value itself on both targets, because 2^31 has no
`i32`, and so is `-(-2147483648)`. The oracle answers the same. A builtin there is handed plain
numbers, and the `f32` of the same magnitude is the same number with a genuine `+2147483648`
answer, so each CPU walk wraps an integer-typed builtin's result, and a negation, by its IR
type. The oracle used to answer `2147483648` for both, until the GPU differential drew such a
program on WebGL2 (#349).

## 46. What a texture is asked, and by which integer

Four things a texture read takes that WGSL spells and this surface did not (#147). Each was
measured on real Tint and a real WebGL2 driver before it was written, with a broken shader fed
to the same instrument first.

### A mip level on the size query

```ts
const full = textureDimensions(atlas);
const half = textureDimensions(atlas, 1);
```

The second form was `expects 1 argument(s), got 2`, and the GLSL column had spelled
`textureSize(t, int(level))` all along — only the front end refused it. Measured accepted on
Tint, and on WebGL2 with a non-constant level too. The level is an integer, so a fractional one
is refused like every other texture level.

### The layer count of a storage array

`textureNumLayers` on a `texture_storage_2d_array` answered `takes a sampled texture; … has no
sampler`, which is the wrong answer and the wrong reason. It is a `u32` now, and a storage
texture with no layers is told so in its own words. WGSL-only, like the rest of the storage
family: `compile()` emits no GLSL text for an image load or store (§33).

### Either integer as a texel coordinate

WGSL types a texel coordinate `i32, or u32`. This surface accepted both and emitted both — and
GLSL's `texelFetch` has no unsigned overload:

```
texelFetch(t, uvec2(0u, 0u), 0)         REJECTED: 'texelFetch' : no matching overloaded function
texelFetch(t, ivec2(uvec2(0u, 0u)), 0)  COMPILES
```

So `textureLoad(t, vec2u(...), 0)` compiled clean here and failed on WebGL2. An unsigned
coordinate is now wrapped in the signed constructor of the texture's own width. A signed
coordinate — what every existing program writes — emits exactly the bytes it always did.

### A const-expression as the gather component

WGSL asks for a const-expression, not a literal, so a module constant is one:

```ts
const CHANNEL = 1;
const four = textureGather(CHANNEL, atlas, smp, uv);
```

That was `must be … written in the call`. A LOCAL is still refused: its value is not known until
the shader runs.

### A mip level, except where there are none

`textureDimensions(t, level)` is the two-argument form WGSL has for a sampled or a depth
texture, and it was an arity error here while the GLSL column had spelled
`textureSize(t, int(level))` all along. A STORAGE texture does not get it, and that is measured
rather than reasoned:

| spelling | WGSL (Tint) |
| --- | --- |
| `textureDimensions(t: texture_2d<f32>, 0u)` | accepts |
| `textureDimensions(t: texture_2d<f32>, <runtime u32>)` | accepts |
| `textureDimensions(t: texture_depth_2d, 0u)` | accepts |
| `textureDimensions(t: texture_storage_2d<r32float, read>, 0u)` | **"no matching call"**, 33 candidates |
| `textureDimensions(t: texture_multisampled_2d<f32>, 0u)` | **"no matching call"**, 33 candidates |

A storage texture and a multisampled one have exactly one level, so there is no level to ask
for, and the extra argument is refused where it is written rather than emitted for Tint to
reject.

On the CPU oracle a `CpuTexture` holds the mip levels of the texture it stands for (change 0177),
and `textureLoad(t, c, level)` and `textureDimensions(t, level)` read that level. WGSL forces no
result for a level outside the texture, so the oracle takes one of the results it allows, as it
does for a coordinate outside the texture (§33): a level past the last reads the last level, and
a negative or NaN level reads level 0.

### The storage format that is not core

The format list is the set a device stores to with NOTHING requested, because a format outside
it compiles on Tint and then fails when the host builds the bind group — a wrong program with
no diagnostic anywhere. `bgra8unorm` is the seventeenth entry and the first that is not core.
Measured on two independent Chromium builds, asking a real device for a bind group layout at
each access mode:

| device | `bgra8unorm` at `write` | at `read` | at `read_write` |
| --- | --- | --- | --- |
| nothing requested | **refused** | refused | refused |
| requested `bgra8unorm-storage` | accepts | **refused** | **refused** |

Tint compiles every one of those spellings, so neither a shader compiler nor the compile gate
can tell them apart. So the format is authorable at `write`, refused at the other two with the
reason that is about this format, and a module using it derives the `bgra8unormStorage`
capability from the binding's own format:

```ts
declare const dst: texture_storage_2d<"bgra8unorm", "write">;
// reflect(m).requiredFeatures includes 'bgra8unormStorage'
// hostFeaturesFor(wgslBackend, …) turns that into 'bgra8unorm-storage'
```

The TIERED texture formats — `r8unorm`, `rg8unorm`, `rgb10a2unorm`, `rg16float` and their
siblings — are still absent, and that is a measurement too: no adapter reachable from this
repository reports `texture-formats-tier1`, both Chromium builds refuse every one of them at
every access mode even with every adapter feature requested, and three of the names
(`r16snorm`, `rg16snorm`, `rgba16snorm`) are not valid enum members there at all. `read_write`
beyond `r32uint`, `r32sint` and `r32float` is in the same position: every format was refused on
both builds with every adapter feature enabled. Adding either from the specification's word
alone is exactly the mistake this list exists to prevent, so they wait for a device that can
answer.

### A WGSL language feature is not a device feature

A language feature is a property of the shading language rather than of the device: it is not
requested at `requestDevice`, it is either present in the browser's WGSL implementation or not.
`reflect()` reports the ones the module's source uses:

```ts
for (const f of reflect(m).requiredLanguageFeatures) {
  if (!navigator.gpu.wgslLanguageFeatures.has(f)) throw new Error(`WGSL lacks ${f}`);
}
```

Here that is `readonly_and_readwrite_storage_textures`, reported when the module binds a
storage texture at `"read"` or `"read_write"`; a `"write"` one is core and needs nothing.
Measured on Chromium: `navigator.gpu.wgslLanguageFeatures` reports the name, the module
compiles with and without a `requires` directive, and a `requires` naming a feature the browser
lacks is refused — so the check belongs at the host, before the module is built. This item
emitted no directive; §50 later made the WGSL writer lead with
`requires readonly_and_readwrite_storage_textures;` for such a binding, and §47 adds a second
row, `packed_4x8_integer_dot_product`, which is reported and not emitted.

### What the editor says

The ambient declarations now describe what the compiler lowers, and no more. `E` is constrained
to `f32`, `i32` and `u32`, so `texture_2d<bool>` is red in the editor as it always was in the
compiler; `textureLoad` is typed by the texture's element, so a fetch from a `texture_2d<u32>`
is a `vec4u` in both; every texel coordinate takes either integer vector; and `bgra8unorm` is
in the format union, admitted at `"write"` and refused at the other two by the same conditional
type that already enforced the `read_write` rule.

## 47. The packed 4x8 integer builtins

Eight builtins that read a `u32` as four bytes, or write four back (wgsl.txt:21906/21920). Every
one was an unknown name on this surface:

```ts
const lit = dot4U8Packed(weights, texels); // u32: four unsigned byte products, summed
const signed = dot4I8Packed(weights, texels); // i32: four signed byte products, summed
const bytes = unpack4xU8(texels); // vec4u, the low byte into component 0
const signedBytes = unpack4xI8(texels); // vec4i, each byte SIGN-EXTENDED
const packed = pack4xU8(bytes); // u32, each component TRUNCATED to its low byte
const saturated = pack4xU8Clamp(bytes); // u32, each component clamped into [0, 255] first
const packedI = pack4xI8(signedBytes); // u32 too, truncated
const saturatedI = pack4xI8Clamp(signedBytes); // u32 too, clamped into [-128, 127] first
```

The values are not read off the specification. Each call was DISPATCHED on a real device through
the compile gate's own instruments and the buffer read back, and the CPU oracle was written to
those numbers:

| call | the device wrote |
| --- | --- |
| `dot4U8Packed(0x01010101, 0x01010101)` | `4` |
| `dot4U8Packed(0xFF000000, 0xFF000000)` | `65025`, which is 255 × 255 |
| `dot4I8Packed(0xFF000000, 0xFF000000)` | `1`, because 0xFF is −1 signed |
| `dot4I8Packed(0x80808080, 0x01010101)` | `-512`, which is 4 × (−128 × 1) |
| `pack4xU8(vec4u(0x1FF, 0, 0, 0))` | `0xFF` — TRUNCATED, not clamped |
| `pack4xU8Clamp(vec4u(400, 2, 3, 4))` | `0x040302FF` — 400 saturates to 255 |
| `pack4xI8Clamp(vec4i(400, -400, 3, 4))` | `0x0403807F` — 127 and −128 |
| `unpack4xI8(0x04FD02FF)` | `(-1, 2, -3, 4)` |

Every pack returns a `u32`, the SIGNED ones included: the result is four bytes in a word, not a
number with a sign (WGSL index.bs:20307, :20341). Only the unpacks and `dot4I8Packed` are
signed. Typing `pack4xI8` as an `i32` emitted WGSL Tint refuses — measured, assigning it to an
`i32` is "cannot assign 'u32' to 'i32'", and adding it to `dot4I8Packed`'s result is "no
matching overload for 'operator + (u32, i32)'".

### Not supported yet on the WebGL2 tier, and not an extension

The GLSL backend has no lowering for the eight packed-byte builtins yet (Rule 10.3). It inlines
`pack4x8unorm` by hand (§44), and these eight have no such lowering. So a module that uses one
derives the `packed4x8Dot` capability and fails closed on that target. The WGSL half still emits,
and the GLSL half is absent with the capability named, the same shape the storage-texture rows
use. `examples/gallery/packed-bytes/packed-bytes.shade.ts` is registered `renderable: false` until the lowering
exists, and the gate runs its Tint half alone. No rule defers this family by name.

On the WGSL side there is nothing to declare, and that is measured rather than assumed:

| spelling | Tint |
| --- | --- |
| the call, with nothing declared | accepts |
| `requires packed_4x8_integer_dot_product;` | accepts, changes nothing |
| `enable packed_4x8_integer_dot_product;` | **"expected extension \| Possible values: 'clip_distances', 'dual_source_blending', 'f16', 'primitive_index', 'subgroups'"** |

It is a WGSL *language* feature, not an extension: a property of the browser's implementation
rather than of the device, and not something requested at `requestDevice`. So the emitted module
carries no directive and the host checks for it before it builds the shader module:

```ts
for (const f of reflect(m).requiredLanguageFeatures) {
  if (!navigator.gpu.wgslLanguageFeatures.has(f)) throw new Error(`WGSL lacks ${f}`);
}
```

A module that declares its own function under one of the eight names keeps the call to its own
function, by the additivity rule every builtin this surface adds follows — and it then needs
neither the capability nor the language feature, because it never reaches the builtin.

## 48. Compare-exchange, the uniform load and the texture barrier

Three WGSL builtins, each an unknown name before. The GLSL ES 3.00 writer has no form of them, so
a module using one fails closed on that target. The WebGL2 tier runs
a `@compute` entry that reaches no texture as the pass program of change 0054 (Rule 11.8), and
that program is not made by that writer. The rules do not say which of the three builtins the pass
program gives a form, so this section does not say.

### `atomicCompareExchangeWeak`

Stores a value only when the location holds the one you name, as one indivisible step, and
answers what the location held BEFORE the call plus whether the store happened:

```ts
const claim = atomicCompareExchangeWeak(claimed, 0, gid.x + 1);
if (claim.exchanged) {
  leader = lid.x; // this invocation won it
}
```

The result is a STRUCT, and WGSL gives it no writable name. Measured on Tint:

| spelling | Tint |
| --- | --- |
| `let r = atomicCompareExchangeWeak(&a, 1u, 2u);` | accepts |
| `r.old_value`, `r.exchanged` | accepts |
| `r.oldValue` | **"struct member oldValue not found"** |
| `var r: __atomic_compare_exchange_result<u32> = …;` | **"invalid type for variable declaration"** |
| the call with its result ignored | accepts — it is not `@must_use` |

So the fields are spelled the way the target spells them, in snake_case, the result is bound with
`const` and never annotated, and **no struct declaration is emitted**: WGSL's is built in, and
declaring one would shadow it. The type exists in the IR and in the editor and in neither
backend's output.

"Weak" names a hardware licence to fail spuriously. The CPU oracle does not exercise it — one
invocation at a time, so a comparison that holds cannot be beaten to the location — and a shader
that loops until it succeeds, which is the shape WGSL documents, is correct on a device and here.

### `workgroupUniformLoad`

One value read out of workgroup memory with a barrier on each side, so every invocation of the
workgroup gets the same one:

```ts
const agreed: u32 = workgroupUniformLoad(leader);
```

It carries a barrier's placement rules, because it *is* two barriers around a read:

| spelling | Tint |
| --- | --- |
| in a compute entry, outside any branch | accepts |
| inside an `if` or a `switch` on a uniform, or on `workgroup_id` | accepts |
| inside an `if` on `local_invocation_id`, after a `return` or a `break` taken under one, or in a loop it bounds | **"'workgroupUniformLoad' must only be called from uniform control flow"** |
| right of `lid.x > 2 &&` or `lid.x > 2 \|\|` | **"'workgroupUniformLoad' must only be called from uniform control flow"** |
| in an arm of `lid.x > 2 ? … : …` that picks an array or a struct | **"'workgroupUniformLoad' must only be called from uniform control flow"** |
| in the condition of a loop that a `continue` under `local_invocation_id` cuts short | **"'workgroupUniformLoad' must only be called from uniform control flow"** |
| of a storage pointer | **"no matching call"**, both candidates workgroup pointers |
| of a `vec4`, of an array element | accepts — any shape that memory holds |

The compiler reads the call with §54's uniformity walk, as it reads a barrier, so the refused
rows are TS8052 at the call, worded as the barrier's, and the accepted ones compile. It used
to refuse every `if` and `switch` around the call with TS8034, the uniform ones included, and to
pass an early `return`, a helper called under a branch and a loop bound, which Tint refuses.
Where the walk cannot classify the flow, as under a helper it does not see through (#180), the
call is refused inside an `if` or a `switch` the author wrote, as the old rule refused it, and
compiles anywhere else, as it did: right of `opaque() > 0.5 &&` and in an arm of
`opaque() > 0.5 ? … : …` too, where a helper that writes makes the compiler write the operand as
an `if` of its own (§26).

A render entry needs no rule of its own here: a workgroup variable read from one is already
refused where it is read, which is the sentence that names what the author has to move.

### `textureBarrier`

Holds every invocation of the workgroup until all have arrived, ordering their writes to the
TEXTURE address space. A statement, in a compute entry, in uniform control flow — the same two
rules `workgroupBarrier` has, and Tint states them the same way ("must only be called from
uniform control flow", "built-in cannot be used by vertex pipeline stage").

It compiles with no storage texture in sight, so nothing in the module's shape announces what it
needs. It belongs to the `readonly_and_readwrite_storage_textures` WGSL language feature, and
`reflect().requiredLanguageFeatures` is what says so — the same field a readable storage texture
reaches for.

`examples/gallery/compute-sync/compute-sync.shade.ts` runs all three, registered `renderable: false`.

### A reserved word is not the author's problem

The example above names its uniform load `agreed`, not `shared`. When this section landed,
`shared` was a WGSL reserved keyword the compiler did not rename, and the compile gate caught
`'shared' is a reserved keyword` from Tint with no diagnostic from the compiler first. §62 closed
that gap: a local named `shared` is now emitted as `shared_`, and since change 0070 so is a name
of every other kind.

## 49. The editor and the compiler agree

Nullable reads and hovers follow §76 (change 0098). The editor replaces TS18047, TS18049,
TS2531 and TS2533 with the compiler's TS8003 at the same location and displays the logical
`T | null` or `T | null | undefined` type.


The ambient library is a second implementation of this surface's type rules, written in
TypeScript's vocabulary rather than the compiler's, and two implementations drift. A rule the
ambient lib states more NARROWLY than the compiler is the worse failure: red squiggles on a
program that compiles, which stops an author who was right. Eight such rows are closed:

| spelling | the editor used to say | now |
| --- | --- | --- |
| `select(a, b, c)` on bools | "Argument of type 'boolean' is not assignable to parameter of type 'Numeric'" | clean |
| `select(vec2b(…), vec2b(…), c)` | the same, about `vec2b` | clean |
| `vec3(x, v2)`, `vec4(x, v2, w)`, `vec4(x, y, v2)` | "Argument of type 'f32' is not assignable to parameter of type 'vec2'" | clean |
| `f32(true)`, `i32(true)`, `u32(true)` | "Argument of type 'boolean' is not assignable to parameter of type 'number'" | clean |
| `m[3].xyz` and `m[0] = vec4(1.)` on a `mat4`, and the same on every square matrix | "Property 'xyz' does not exist on type 'never'"; "Type 'vec4' is not assignable to type 'never'" | clean |
| `m[i]` on a `mat4` or a `mat2x3`, with `i: u32` or a `for` counter, and `m[0][1]` | "Element implicitly has an 'any' type because expression of type 'u32' can't be used to index type 'mat4<f32>'" | clean |
| `v[0]` and `v[i]` on a `vec4`, read or written | the same, on type 'vec4' | clean |
| `v.yx` on a `vec2`, `v.zyx` on a `vec4`, `c.bgra` | "Property 'yx' does not exist on type 'vec2'" | clean |

`select` takes any scalar or vector WGSL gives it, bools and emulated doubles included
(wgsl.txt:21338-21352). The call `select(f, t, c)` also takes a matrix, a struct or a fixed-size array with a `bool`
`c`, which §31 lowers to an `if`, and the editor takes it as `compile()` does (Rule 12.7). The vector constructors take a component vector anywhere, not only
first (20889/20987). A cast takes a `bool`, which is 1 or 0 (20207), `f64` included. A square
matrix's column is a `vecN`, as a non-square
one's always was (§40). The square aliases take their element as a type argument, `mat4<f64>`
being a matrix of emulated doubles (§39), and the argument used to be read by assignability,
under which an `f32` passes for an `f64`. So the default `mat4` was a matrix of doubles to the
editor, whose column was then `never`. A vector and a matrix take any integer index, a runtime one
included, as WGSL indexes them, and the library gave both numeric LITERAL keys only: they
take an index signature now, as `array<T, N>` does, those of doubles included. What the signature
admits and the compiler refuses is the section "An index only the compiler refuses" below. A swizzle is any pick
of one to four letters from one set, repeats and any order included (`parseSwizzle`,
`src/compiler/ts/swizzle.ts`), and the library declared the eight components and the six prefix
swizzles only (`xy`, `xyz`, `xyzw`, `rg`, `rgb`, `rgba`), so `v.yx` was red on a program that
runs; its note and the README called that a false negative. Each vector now declares every pick
the compiler takes. A pick that mixes the two sets (`v.xg`) or reaches past the vector (`v.xz` on
a `vec2`) is refused by both, the compiler's `TS8022` alone in the editor's merged list.

`src/language-service/ambient-parity.test.ts` asserts the AGREEMENT rather than either verdict,
with rows on both sides: a row where both refuse is as much the subject as one where both
accept, and a test that only checked the accepting rows would be green on an ambient lib that
had stopped saying anything at all.

### A write the editor used to allow

Drift runs the other way too, and it is quieter: a rule the ambient lib states more WIDELY than
the compiler is a program that types clean in the editor and is refused by `compile()`. A write
to a read-only resource was one. `src[0] = 1.` on a `declare const src: storage<array<f32>>`
reported nothing from TypeScript; only the compiler's `TS8005` said so, and an author reading
the editor saw a green file.

The access mode reaches the library now (§1): `storage<T>` and `uniform<T>` resolve to
`ReadView<T>`, which makes every field, lane and index signature `readonly` all the way down,
and `storage<T, "read_write">` resolves to `T` itself. So the write is TS2542 on an index and
TS2540 on a field as it is typed, and the read_write binding beside it stays clean — which is
the point, because a readonly index signature that was not per binding is exactly the false
positive this surface removed once already, when every compute kernel reported TS2542 on the
store it exists to make.

| spelling | the editor used to say | now |
| --- | --- | --- |
| `src[0] = 1.` on `storage<array<f32>>` | nothing | TS2542 |
| `camera.fov = 1.` on `uniform<Camera>` | nothing | TS2540 |
| `b.w[0] = 1.`, `xs[0].q = 1.` (one level down) | nothing | TS2542, TS2540 |
| `dst[0] = 1.` on `storage<array<f32>, "read_write">` | clean | clean |
| `storage<T, "write">` | TS2314, "requires 1 type argument" | TS2344, against the two words |

A read is untouched, which is what the view must not cost: a struct copied out of a read array,
`length(p.offset)`, `.length` on a read array, a method called on a class-typed read binding and
`array<f32, 3>` still not being an `array<f32, 2>` are all measured in
`src/language-service/ambient-storage-access.test.ts`, which pins both directions. `uniform<T, "read">` is
TS2314 as it always was, because `uniform<T>` still takes one type argument; what changed there
is the compiler's own sentence beside it (§1).

### Two writes only the compiler refuses

The read view is a TYPE, so it sees writes that are typed as writes. Two are not, and the
editor is silent about both while `compile()` refuses them:

```ts
declare const bins: storage<array<atomic<u32>>>;
atomicAdd(bins[0], 1); // TS8005 from the compiler, nothing from TypeScript

class Acc { total: f32 = 0. as f32; add(x: f32): void { this.total = this.total + x; } }
declare const acc: storage<Acc>;
acc.add(1.); // TS8035 from the compiler, nothing from TypeScript
```

An `atomic<T>` is one symbol-keyed brand, and `ReadView` passes a symbol key through as it
stands: there is no property to mark `readonly`, because an atomic is written through a CALL
and not through an assignment. A method is a call signature, which no mapped type preserves,
so the view stops at the method boundary — and it has to, since `Acc.add` is declared once and
shared by a read binding and a read_write one alike. Both sentences name the declaration to
write (`Write "declare const bins: storage<array<atomic<u32>>, "read_write">" to write to
it.`), so the remedy is the same one the indexed write gets; only the layer that says it
differs. Recorded as the Appendix B row for design rule 6.2 in `docs/language-design.md`.

### An index only the compiler refuses

The index signature a vector and a matrix take admits what an array's does, and the compiler
alone refuses the rest:

| spelling | the compiler | the editor |
| --- | --- | --- |
| `m[4]` on a `mat4`, `v[4]` on a `vec4` | TS8016, "Index 4 is out of range for length 4." | the compiler's sentence alone |
| `m[j]` with `j: f32` | TS8003, "Index must be i32 or u32." | the compiler's sentence alone |

Each drew TS7053 beside the compiler's sentence while the two types took literal keys only, two
sentences for one mistake, and now draws one. Plain `tsc` has no compiler beside it and says
nothing about either, as it says nothing about `a[5]` on an `array<f32, 3>`.

### A write the editor refuses and the compiler takes

Drift the other way, which §49 calls the worse failure: red on a program that runs.

| spelling | the compiler | the editor |
| --- | --- | --- |
| `s = 1.` on `declare const s: storage<f32, "read_write">` | `var<storage, read_write> s: f32;` then `s = 1.0` | TS2588, "Cannot assign to 's' because it is a constant" |

It is the price of the keyword. A binding is `declare const` (§1), and TypeScript will
not assign to a `const` whatever its value type is: no ambient declaration can close it,
because `const` is the keyword's meaning and not the type's. It reaches only a WHOLE-binding
write — a scalar, a vector, a struct or an emulated double assigned as one — and a compute
kernel's `out[gid.x] = …` or `p.scale = …` is untouched, which is why no example and no test in
the tree met it before `remedy-lines.test.ts` pasted a remedy in and measured what was left.
The remedy it names is still the right line; the editor simply says one more thing about it.
Appendix B's row for design rule 12.7 carries it. A square matrix column, `m[0] = vec4(1.)` on
a `storage<mat4, "read_write">`, was a second row here, and it is closed: the table at the head
of this section has it.

### The second type argument, where the two layers still part

| spelling | the compiler | the editor |
| --- | --- | --- |
| `type A = "read_write"` then `storage<array<f32>, A>` | TS8002, `got A`: the mode is read off the literal type and an alias is not one, so it is recovered as read_write | clean, since `A` satisfies `StorageBufferAccess` |
| `storage<array<f32>, "read_write", "x">` | clean; a third type argument is not read | TS2707, "requires between 1 and 2 type arguments" |
| `declare let counts: storage<array<u32>>` beside `counts[gid.x] = 1` | TS8099 on the declaration alone: the binding is recovered as read_write, so the write is not a second sentence | TS8099 and TS2542 on the write, because the library reads the type as DECLARED and the recovery is the compiler's |

Each is one mistake answered twice or once too few, never a program that runs differently. The
first two follow from where the mode is read: the compiler reads a string literal type out of
the declaration, TypeScript checks an assignable constraint. The third is the cost of recovery
— a refusal that keeps the binding alive so the rest of the file still resolves cannot also
reach back into the ambient library and change the type it was declared with.

### Three compositions the editor now takes

`vec4(x, v3)` and `vec4(v2, v2)` are real WGSL and the compiler takes both, and they were left
undeclared: a second two-argument `vec4` overload cost TypeScript the contextual type it used to
infer through vector arithmetic, and `vec4(mix(c * 0.5, d, 0.5), 1.)` reported TS2769 on a
program that compiles. The projection now writes `c * 0.5` its vector type before TypeScript
reads it, so `mix` infers `vec3` from its own arguments and needs no context, and both
compositions are declared. So is the identity, `vec3(v)` on a `vec3`, which the converting
forms skipped. A measurement over every constructor and conversion row of Tint's `core.def`
whose types are scalars and vectors (92 instances) found these three shapes and nothing else;
`coredef-overloads.test.ts` now holds every one of those instances to both halves.

### A binding takes an object type literal

```ts
interface P { m: mat4 }
declare const U: uniform<P>; // fine
declare const V: uniform<{ m: mat4 }>; // fine: one anonymous struct (change 0165)
```

Both layers take the literal. The compiler synthesises one anonymous struct for each field set, and
a binding holds it with the layout of a named struct.

### The type the editor gives an expression

Agreeing on which programs are valid is half of this section. The other half is the TYPE each
expression has. The front end gives every expression it lowers a type, and the editor's checker
gives the same expression a type of its own from the ambient library. Because the scalar brands
are optional, a declaration that says `number` where the compiler means `u32` draws no error in
either layer. It shows only in what an author reads: a hover, a completion list, signature help.
`src.length` on a runtime-sized storage array was one: the compiler reads it as the builtin `arrayLength(&src)`,
a `u32` (§20), and the editor said `number` until #271.

The front end records the type of every expression it lowers
(`CompileTsSourceResult.expressions`). `src/language-service/expression-parity.test.ts` compares
that type with the checker's on every program under `examples/` and `journeys/`. What it
reports is the first divergence: a property access, an element access or a call whose receiver
and arguments agree, but whose own type does not. The divergences still open are listed in the
test's own table, which is the one list of them, by what each reads and the two types. The table
is shrink-only: a divergence it does not list fails, and so does a row that no longer occurs.

A builtin's declarations are generated from Tint's own overload table, `core.def`, one overload
per row (proposal 0017, `src/language-service/builtin-signatures.ts`), for every family that
table's claims mark SUPPORTED: the math builtins, the derivatives, and the bit and packing
builtins, all but `bitcast`, whose result is chosen by a type argument; and the atomics, the
barriers, whose rows take a location WGSL passes by pointer and an author
writes bare (`atomicAdd(bins[i], 1)`); the `arrayLength` row stays in the table for `xs.length`
to read, and no declaration is generated for it (change 0112). `dot(a, b)` on two
`vec3u` is a `u32` in the editor as it is in the compiler, and `max(n, u32(3))` a `u32`, where
both said `number`. A row over a scalar gives each argument its own type parameter and returns
`ScalarOf<…>` over those type parameters, which the ambient library declares once (proposal 0063, §9.3 of the language
design rules): `f64` where any argument is one, or else the scalar of the first argument that
carries a brand, `bool` for a boolean, and `number` when none does. The hover does not show that emulation (change 0201, Rule 12.7). At a
call the compiler lowered, it shows the form that the compiler's argument types select, in the
compiler's types and with the declaration's parameter names: `atan2(a, b)` on two `f32` values
hovers as `function atan2(y: f32, x: f32): f32`, under it the TSDoc of the declaration, and the
declaration that go to definition opens reads `atan2<Y extends number, X extends number>(y: Y, x: X):
ScalarOf<Y, X>`. A vector is spelled by the name the ambient library declares: `vec3`, `vec3i`,
`mat4x4`, `vec3f64`. The compiler reads the same rows for the call's result and its argument
check; `ATOMIC_INTRINSICS` and `BARRIER_INTRINSICS`, which the CPU runtime carries, are held to
them by the same suite. `src/core/spec-conformance/coredef-overloads.test.ts` holds each supported row to both
halves on a witness per instance. The texture builtins keep the declarations the ambient library
writes, which types every call as `core.def` does, and `coredef-texture-overloads.test.ts` holds
each supported texture row to both halves in the same way, for each element a texture holds.
The declaration of a vector writes its single components, and takes the picks of two to four
components of one letter family, such as `v.xy` or `v.rgb`, from one helper type,
`VecSwizzles` (change 0201, §9.3 of the language design rules). The names and their types are the
ones the compiler takes. The hover of `v.xy` reads `(property) vec3.xy: vec2`, and go to
definition on it opens the vector's interface.

A class field or a function's return the document leaves unannotated is written in by the
projection when the front end types it a scalar: `#width = 0.05` hovers as `f32`, and `get
period() { return this.r * 2. }` returns one, where TypeScript said `number`. So is the type
argument of an array's `reduce` from a value: `xs.reduce((a, x) => a + x, 0.)` is an `f32` in
the editor as in the compiler, where TypeScript took `number` from the `0.`.

`array(...)` reads its element and its count off its values in the editor as it does in the
compiler: `array(uv.x, uv.y, 1.)` is an `array<f32, 3>`, where the editor said `array<number>`.

One call has no type TypeScript can give it: a call whose numeric arguments are all literals,
such as `select(0., 0.15, c)` or `max(1., 2.)`. WGSL types it as an abstract numeric until its
context concretizes it, and TypeScript cannot say which one, since `0.` and `0` are the same
literal type to it. The editor says `number`, and Rule 12.7 makes that the abstract numeric's
spelling; the gate classifies such a call by the rule instead of listing it.

### A reference, to the editor

An object parameter that its function writes is the caller's object, and the author writes no
mark on it (§70, change 0142). TypeScript reads the parameter as its plain type, so references,
rename and completion stay TypeScript's. A written `@inout` or `@out` is the compiler's to
refuse, `TS8073`, and the editor shows that diagnostic alone, with no TS1206 beside it. What the
checker cannot see is the compiler's to say too: an argument that may be a second name of an
object (`TS8073`), two names of one object in one call (`TS8074`) and a local read before it is
assigned (`TS8075`). The service shows these diagnostics with its own. A hover is the
compiler's. On a parameter that the function writes it shows `(parameter) c: Cell`, then
"The caller's object: this function writes it", and that assigning to a field or an element changes
the object the caller passed. Signature help shows the
plain signature. The ambient library does not declare `inout<T>` and `out<T>`: a written type
form is `TS8028` with the removal sentence, in the editor as in the compiler. The call site
carries no mark. `src/compiler/ts/reference-parameters.test.ts` and
`src/compiler/ts/object-reference.test.ts` read each program and each refusal in both halves.

### An optional value, to the editor

`T | undefined` (§76, Rule 7.10, change 0088) is the type TypeScript already checks: its
checker narrows `v` after `if (v !== undefined)` and reports TS18048 (`'v' is possibly
'undefined'`) at a read nothing narrowed, TS2532 (`Object is possibly 'undefined'`) at a
member or an index read through one, and TS2538 (`Type 'undefined' cannot be used as an index
type`) at one used as an index. The compiler follows the same narrowing forms (§76 lists
them), so a program the editor accepts compiles, and at an un-narrowed read it reports its own
`TS8003`, which names the test and the fallback to write: `"v" is "f32 | undefined" here, and
"*" takes an f32. Test it first, "if (v !== undefined)", or give the absent case a value, "v ??
0.".` The merged list shows that sentence alone: TypeScript's TS18048, TS2532 and TS2538 are the
same mistake (`SAME_MISTAKE` in `src/language-service/diagnostics/same-mistake.ts`), as its TS2454 gives way to
`TS8075`. The forms the compiler does not follow (a user type guard, an aliased condition,
`typeof v === "undefined"`, `switch (true)`) are the one place the editor is quieter than the
compiler, each recorded in Rule 7.2 with the test to write. A hover is the type as TypeScript
spells it in both halves: `let v: f32 | undefined` hovers as `let v: f32 | undefined`, and a
function with `return undefined;` beside `return x * 0.5;` and no written result as
`function halfOf(x: f32): f32 | undefined`.
`src/compiler/ts/optional-values.test.ts` reads each form and each refusal in both halves.

## 50. `enable`, `requires`, and the built-in values behind an extension

WGSL turns a language extension on with a module-scope `enable f16;` and names a *language*
extension with `requires <feature>;` — two different axes, and neither had an author spelling.

**Some built-in values derive their own `enable`.** `builtin<"clip_distances", T>` is a
shader-creation error without `enable clip_distances;` — Tint says `use of
'@builtin(clip_distances)' requires enabling extension 'clip_distances'` — so writing the id is
the whole declaration. The compiler emits the directive, `reflect().requiredFeatures` grows the
neutral capability, and `hostFeaturesFor(wgslBackend, …)` turns it into what the host requests
at `requestDevice`.

```ts
"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  cd: builtin<"clip_distances", array<f32, 4>>; // vertex OUTPUT only, N from 1 to 8
}

@fragment
export function fs(pi: builtin<"primitive_index">): vec4 { // fragment INPUT only
  return vec4(f32(pi), 0., 0., 1.);
}
```

| id | stage and direction | type | capability · directive · host feature |
| --- | --- | --- | --- |
| `clip_distances` | vertex output | `array<f32, N>`, 1 ≤ N ≤ 8 | `clipDistances` · `enable clip_distances;` · `clip-distances` |
| `primitive_index` | fragment input | `u32` | `primitiveIndex` · `enable primitive_index;` · `primitive-index` |
| `subgroup_invocation_id` | compute **or fragment** input | `u32` | `subgroups` · `enable subgroups;` · `subgroups` |
| `subgroup_size` | compute **or fragment** input | `u32` | `subgroups` · `enable subgroups;` · `subgroups` |
| `subgroup_id` | compute input | `u32` | `subgroups` · `enable subgroups;` · `subgroups` (change 0117) |
| `num_subgroups` | compute input | `u32` | `subgroups` · `enable subgroups;` · `subgroups` (change 0117) |

`location<0, vec4, { blend_src: 0 | 1 }>` on a fragment output derives `dualSourceBlending` the same way (§53).

`clip_distances` used to be admitted with no stage rule and no size rule at all: it sat on a
fragment input and emitted WGSL Tint refused. Each row's stage, direction and type is now
checked at the authoring line. The subgroup pair read as compute-only, which refused a legal
fragment program; both stages are accepted. `subgroup_id` and `num_subgroups` are compute inputs
only, as Tint has them: on a fragment entry Tint answers `only valid as a compute shader input`,
and the front end refuses the pair there first (`TS8025`).

**`clip_distances` and `primitive_index` fail closed on GLSL ES 3.00.** That target has no row
for either capability, so `emitGlslModule` throws `SD0030` naming it rather than emitting a
varying a WebGL2 driver would reinterpret. The four subgroup values do not fail closed: on GLSL
ES 3.00, as on the CPU oracle, a subgroup is one invocation (Rule 11.21, change 0117), so
`subgroup_invocation_id` is `0u`, `subgroup_size` is `1u`, `subgroup_id` is the local invocation
index and `num_subgroups` is the workgroup size. §77 has the table, and the determinism report
names what that meaning cannot keep.

**The author spelling for the rest: a string directive beside `"use typeshade"`.** An
extension no use in the file derives is turned on by the file itself. `f16` is the one no use can
derive, since its type is not on this surface yet (Rule 4.7). `subgroups` is derived by the four
built-in values of the table above and by a call to any of the 21 subgroup built-in functions
(§77, change 0117); the directive turns it on for a file that reads none and calls none, which is
a file that only passes the module on to one that does:

```ts
"use typeshade";
"enable subgroups";
```

One extension per directive, WGSL's own name. The vocabulary is the WGSL backend's capability
profile, so it is exactly the list the writer can emit a directive for: `clip_distances`,
`dual_source_blending`, `f16`, `primitive_index`, `subgroups`. A misspelled name is `TS8050`
naming them, and enables nothing — a typo does not also fail the module closed on a capability
it never asked for. A file with no directive emits the same bytes it always did.

**A type derives an extension too (change 0194).** An `atomic<vec2u>` in a storage binding (§23)
derives the capability `atomicVec2uMinMax`, and the WGSL writer begins the module with
`enable atomic_vec2u_min_max;`. The capability is derived only: `capabilityMatrix` reports it
`declarable: false`, and the string directive `"enable atomic_vec2u_min_max"` is TS8050, naming
the type, since the type already says what the directive would. The device feature the extension
needs, `atomic-vec2u-min-max`, is an optional feature of the program: `reflect().optionalFeatures`
lists it apart from `requiredFeatures`, the manifest carries it as `optionalFeatures`, and the
runtime asks the adapter for it where the adapter has it (§69). A module without the type has
neither the directive nor the feature.

**The `requires` axis.** A WGSL *language* extension changes what the text may say and is
checked by the host against `navigator.gpu.wgslLanguageFeatures`, not requested at
`requestDevice`. `reflect().requiredLanguageFeatures` reports it and the WGSL writer emits the
directive. One row is emitted today: a storage texture bound `read` or `read_write` needs
`readonly_and_readwrite_storage_textures`, since core WGSL gives a storage texture `write` only
(`textureBarrier` reports the same row, §48). The packed 4x8 builtins' feature,
`packed_4x8_integer_dot_product`, is reported and carries no directive (§47).

```wgsl
requires readonly_and_readwrite_storage_textures;

@group(0) @binding(0) var acc: texture_storage_2d<r32float, read_write>;
```

**What this deliberately does not reach.** Three rows were settled by measurement against the
Tint of the Chromium the compile gate runs (2026-09-21):

- `builtin<"global_invocation_index">` and `builtin<"workgroup_index">` are in the WGSL text
  and in neither Tint's builtin vocabulary: the module dies with `expected builtin value name`,
  whose own "possible values" list omits both. Admitting them would move the failure further
  from the author, not closer.
- WGSL's `@builtin(frag_depth, less)`, the conservative-depth mode, is refused at the comma:
  `expected ')' for builtin attribute`. There is nothing to lower it to.
- `requires uniform_buffer_standard_layout;` is refused by Chromium 141
  (`chromium_headless_shell-1194`) with `feature 'uniform_buffer_standard_layout' is not
  supported`, and accepted by Chromium 153, which lists the feature. Either way nothing this
  compiler emits asks for it, and that is the point: a `requires` naming a feature an
  implementation lacks is itself a shader-creation error, so emitting it could only NARROW
  where a module runs. §51 pads the uniform array instead, which needs nothing of the device.

And three by design, with no measurement to take:

- `var<immediate>`, `const_assert` and `@must_use` on a user function have no spelling here.
  The first two have no TypeScript shape to hang on; `@must_use` is an emit decision the
  writer makes, not an author one.
- The `diagnostic(...)` directive is not written by hand, and the `"use typeshade"` front end
  emits none. The compiler rewrites what the `derivative_uniformity` filter would have switched
  off (§54, change 0132), so the filter is not borrowed (Rule 1.4). A module assembled with the
  IR builder (`typeshade/core/ir`) can still carry `diagnostics` on its `ModuleDecl`.
- Four declarable capabilities — `floatRenderTarget`, `float32Blend`, `float32Filterable` and
  `multiview` — are still unspellable from a `"use typeshade"` source. (`capabilityMatrix`
  reports nine of its nineteen rows `declarable`; the other five are the extensions above.) `"enable ..."` takes the
  WGSL extension names, and none of those four is one: three are activated by the host at
  `requestDevice` or `gl.getExtension` and cost the shader no token at all, and the fourth is a
  GLSL `#extension`. A module that needs one is assembled with `module({ enables: [...] })`.

**What a host must actually do, and what the gate does.** An extension-gated id costs a device
feature, and a device only has one if it was asked for. `requestDevice()` with no
`requiredFeatures` gives a device with none, and Tint then answers `extension 'clip_distances'
is not allowed in the current environment` — which reads like a bad emit and is not one. So
`scripts/compile-gate.ts` derives the features the corpus needs from the modules themselves
(`hostFeaturesFor(wgslBackend, reflect(m).requiredFeatures)`), requests the ones the adapter
has, and prints any it lacks rather than dropping them silently.
`examples/gallery/clip-planes/clip-planes.shade.ts` is the evidence: it compiles on the gate's real Tint, on a
device that was asked for `clip-distances`.

`primitive_index` has no registered example, because `primitive-index` is not among that
adapter's features at all (measured: it offers `clip-distances` and `subgroups`, not this).
Its emit is pinned by `src/compiler/ts/builtin-values.test.ts` instead, and its `hostFeature`
string is the one value in §50 that no measurement here could confirm.

## 51. What a uniform lays out: the 16-byte array rule, and the shapes a struct hides

A `uniform` buffer is the one place WGSL changes the bytes under you, and it used to change
them behind the compiler's back.

**Every array element in a uniform starts on a 16-byte boundary.** So `array<f32, 4>` is not
sixteen bytes, it is sixty-four. That is core WGSL, and an implementation that does not offer
the optional `uniform_buffer_standard_layout` language feature refuses a module that says
otherwise — measured on Chromium 141 (`chromium_headless_shell-1194`):

```
'uniform' storage requires that array elements are aligned to 16 bytes, but array element of
type 'f32' has a stride of 4 bytes. Consider using a vector or struct as the element type
instead.
```

**Mind which implementation you measured.** Chromium 153, which is what `bun run gate:compile`
launches when `TYPESHADE_CHROMIUM` is unset (and what CI installs), lists
`uniform_buffer_standard_layout` in `navigator.gpu.wgslLanguageFeatures` and **accepts** the
unpadded module. So "every driver refuses this" is not the argument. Two things that hold on
both builds are:

- the emit and `reflect()` describe the same bytes, which they did not before; and
- the module runs on an implementation without the relaxation, which core WGSL allows there to
  be.

A consequence worth stating plainly: on the newer build the compile gate cannot tell a padded
emit from an unpadded one, so the gate is not what pins this. The unit tests are.

The compiler emits the padding itself. A wrapper struct carries `@size(16)` and the reads are
rewritten one field deeper:

```ts
"use typeshade";

class Palette {
  count: f32;              // a scalar BEFORE the list, which is where @align earns its keep
  weights: array<f32, 4>;  // four floats in the source
  stops: array<vec4, 2>;   // already 16 bytes an element — untouched
}
declare const U: uniform<Palette>;
```

```wgsl
struct _Pad16_f32 {
  @size(16) v: f32,
}

struct Palette {
  count: f32,
  @align(16) weights: array<_Pad16_f32, 4>,
  stops: array<vec4<f32>, 2>,
}

…  U.weights[i].v
```

**Two attributes, fixing two different things.** `@size(16)` inside the wrapper is the element
STRIDE. `@align(16)` on the member is the array's OFFSET, and the wrapper cannot supply it: a
struct's alignment comes from its members, and `@size` does not raise it. With the stride
alone, `count` before `weights` puts the array at offset 4 rather than 16 — and 4 is the
offset `reflect()` does not report, which is the whole bug in one line. On Chromium 141 that
is also a hard error:

```
the offset of a struct member of type 'array<_Pad16_f32, 3>' in address space 'uniform' must
be a multiple of 16 bytes, but 'xs' is currently at offset 4. Consider setting '@align(16)' on
this member
```

On the same build, `@align(16) @size(64)` on the member of a BARE `array<f32, 4>` is refused
with the stride text, because the stride rule is on the element and no member attribute reaches
it; the wrapper supplies the stride and the member attribute the offset, and together they are
accepted. `array<vec2, N>` is padded too (a `vec2` is eight bytes); `array<vec4, N>` and
`array<mat4, N>` are not, because their stride is already a multiple of 16.

**The emit and `reflect()` now describe the same memory.** `reflect()` has always reported a
uniform array under std140's 16-byte stride; it was the emit that disagreed, which is exactly
the class of bug a host discovers as garbled uniforms. For the struct above,
For `interface U { k: f32; xs: array<f32, 3> }`, `reflect().uniforms[0]` reads `k` at 0 and
`xs` at 16, total 64 — and Tint's own layout note for the emitted struct reads `offset(0) k :
f32`, `offset(16) xs : array<_Pad16_f32, 3>`, total 64. Nine shapes were checked that way by
hand against Chromium 141, including an array of structs that hold arrays, a struct element
whose own stride is 8, a `vec2` array between a scalar and a `vec3`, a `u32` array before a
`mat4`, and a nested struct holding a padded array. Every offset and every struct size agrees.
Those were hand measurements, not a pinned gate: what the suite pins is the emitted text and
`reflect()`, in `src/compiler/ts/uniform-layout.test.ts`, which runs in Node and launches no
browser.

The one number that is NOT the WGSL `SizeOf` is `reflect().uniforms[].size`: it is the std140
size, which rounds the struct up to 16, while WGSL's own `SizeOf` may be smaller. A host that
allocates `size` bytes is always correct — it over-allocates at worst — and every OFFSET, which
is what a packer actually writes against, agrees exactly. `examples/emit-reflection-conformance.test.ts`
sweeps both corpora for a uniform-reachable array that reaches WGSL with a stride under 16.

**GLSL ES 3.00 needs none of it.** A std140 block gives `float[4]` a 16-byte stride natively,
which is precisely why the unpadded program links on WebGL2 and dies on WebGPU. The padding is
a WGSL-only lowering; the GLSL text is unchanged, and one host packing feeds both.
`examples/gallery/uniform-array/uniform-array.shade.ts` runs on both halves of the gate.

**A padded array used as a VALUE is rebuilt, not leaked.** The member's element type changed,
so `const w = U.weights` would hand a local the wrapper type and `w[1] * k` would multiply a
struct by an f32 — Tint: `no matching overload for 'operator * (_Pad16_f32, f32)'`. Wherever
the array is read whole rather than indexed — a local, a call argument, a return, a struct
built by value — the authored array is rebuilt from its elements,
`array<f32, 4>(U.weights[0].v, …)`, which costs the loads the copy was going to do anyway.
Writing such an array whole is refused: a constructor is not something to assign to, and a
uniform is read-only, so the only way to reach that shape is a local of a uniform struct's
type.

**Three shapes are refused rather than emitted**, each because nothing here could emit the
bytes `reflect()` reports for it:

| Written | Why |
| --- | --- |
| `array<array<f32, 2>, 3>` in a uniform | Two levels need the 16-byte element rule and there is one member to carry `@align`. Use a list of a struct, or of a `vec4`. |
| `uniform<array<f32, 4>>` — a bare list as the whole binding | No member to carry `@align(16)`, and `reflect().uniforms` describes nothing for it. Wrap it in a struct. |
| one struct bound as `uniform<S>` AND `storage<S>` | The two address spaces lay the same array out differently (std430 keeps the natural stride), so padding it for one corrupts the other. Declare one struct per address space. |

A list of `vec4` is exempt from all three — its stride is already 16 — which is what keeps them
from reading as a blanket ban on lists.

A bare list that is not refused (a sized list of vectors, matrices or structs whose stride is already 16) also draws on WebGL2: the GLSL writer gives it a private one-member std140 block, as it does a bare scalar, vector or matrix (change 0127, OD-11). The authored module and the host layout keep the bare list, and `reflect().uniforms` describes nothing for it, as for a bare scalar. A list of lists stays a backend shortfall, `TS8015`, since GLSL ES 3.00 has no arrays of arrays.

**`@size` and `@align` are still not author attributes.** `@align` on a field is `TS8010`, and
`@size` is `TS8028`, whose sentence names it as WGSL's attribute and says it is not applied: a
field takes the size WGSL's layout gives its type, which `reflect()` reports. Written anywhere
but a field, each is named as a struct field's attribute (§7), except `@align` on a class,
which keeps `TS8010`, `@align on a class is not applied.` Applying them would mean
teaching the layout engine `reflect()` shares with the GLSL writer to read them, and an
attribute the emit honoured while reflection ignored it is the very disagreement this section
closes. They stay refused until both halves move together.

**Four shapes a struct used to hide.** The type map sees a field's type; it does not see which
address space the field ends up in, so these reached the backend as text a driver refuses:

| Written | Refused with |
| --- | --- |
| `interface U { flag: bool }` in a `uniform` or `storage` | `TS8051` — `"U.flag" is a bool; a uniform struct holds numeric scalars only (WGSL's host-shareable rule). Use u32.` |
| `class U { a: f32; b: vec3b }` in a `uniform`, `storage<array<vec2b>>`, `uniform<vec4b>` | `TS8051` — `"U.b" is a vec3b; a uniform binding holds no bool, alone or in a vector (WGSL's host-shareable rule). Use vec3u.`, the path naming the field, `xs[]` for an element or the binding for its whole type (§27) |
| `interface S { xs: array<f32>; k: f32 }` | `TS8051` — a runtime-sized list that is not the last field, so nothing after it has an offset |
| `uniform<array<f32>>` | `TS8051` — a uniform buffer has one size; give the list a length or declare it `storage<T>` |

Beside them, and not an address-space rule at all: `array<T, 0>` (and a negative or fractional
length) is refused at the type as `TS8002`, wherever it is written. A list of no elements has
no use and every index into it is out of range. A binding that holds a list of no fixed length
as a list's element, `storage<array<array<u32>>>` or a struct field `rows: array<array<u32>>`,
is refused as `TS8002` (#793): an array's element has a fixed size in WGSL, and Tint refuses
the module. The sentence names the form that works: `"array<array<u32>>" is a list of lists of
no fixed length, and an array's element has a fixed size (WGSL). Hold the rows flat: the values
in one array<u32> and each row's first index in an array<u32> of offsets, read as
"values[offsets[r] + k]".` A fixed inner length, `storage<array<array<u32, 4>>>`, is accepted.

`bool` is the one worth dwelling on: Tint says `type 'bool' cannot be used in address space
'uniform' as it is non-host-shareable`, while the GLSL writer emitted it into the std140 block
without complaint. That is a silent divergence between the two targets, not a shared failure,
and silent divergence is what this compiler exists to remove. A vector of bools is the same
rule (`type 'vec3<bool>' cannot be used ...`), and was refused only as a scalar until proposal
0008. A `bool` or `vec3b` local, parameter or return is untouched — the rule is about
host-shared bytes.

## 52. Operators, switch and statements: what WGSL spells, and what it does not

**A shift amount is a `u32`, whatever it shifts.** WGSL's only scalar overload is `e1 << e2`
with `e2: u32`. The compound path had always known this; the binary path had not, so
`x << n` with an `i32` `n` emitted `(x << n)` — `no matching overload for 'operator << (i32,
i32)'` on Tint — while `x << 1u`, the one spelling Tint accepts, was refused here by the
equal-types rule. Both paths now agree:

```ts
"use typeshade";

export function f(x: i32, n: i32, u: u32): i32 {
  const a = x << n;        // WGSL (x << u32(n))
  const b = x >> u;         // WGSL (x >> u), no cast needed
  const c = x << 3;         // WGSL (x << 3u), the literal retyped rather than wrapped
  return a + b + c;
}
```

GLSL ES 3.00 carries the same cast, as `uint(n)`. Its §5.9 lets a shift's two operands have
different kinds, so the cast is legal rather than required there — the IR is one tree and both
writers read it, which is how the compound path has always behaved. `&`, `|` and `^` keep the
equal-types rule: there both operands must be one type on both targets. The 0..31 bound on a
literal amount is unchanged.

A shift is componentwise, so the kind rule reads the **element**: `vec2u << vec2u` is two lanes
shifted, not a type error, and a `vec2i` amount takes the same conversion the scalar gets, one
lane wider (`x << vec2<u32>(n)`). Measured on Chromium 141 (`chromium_headless_shell-1194`),
with the broken-shader instrument check passing on both compilers first:

| Written | Tint | ANGLE |
| --- | --- | --- |
| `vec2<u32> << vec2<u32>` | accepted | accepted |
| `vec2<i32> << vec2<u32>` (the conversion this inserts) | accepted | accepted |
| `vec2<i32> << vec2<i32>` (unconverted) | `no matching overload for 'operator << (vec2<i32>, vec2<i32>)'` | accepted |
| `vec2<u32> << u32` (scalar broadcast) | `no matching overload for 'operator << (vec2<u32>, u32)'` | accepted |

So the conversion is load-bearing, and the scalar broadcast — which GLSL ES 3.00 §5.9 takes and
WGSL has no overload for — is refused here rather than emitted, with the splat named in the
message (`x << vec2u(n)`).

One limit, recorded rather than worked around: a lane-wise shift is not expressible in a
`"use typeshade"` file that `tsc` checks. TypeScript's own `<<` yields `number` whatever its
operands are, and a vector type is a branded object, so `const lanes: vec2u = x << n` is
TS2322 under the ambient lib before the compiler ever sees it. The rule lives in the lowering
so the IR path stays correct and so `&`, `|`, `^` and the scalar shifts keep one kind rule
between them; there is no gate example, because no `.shade.ts` can carry one.

**`~`, unary `+`, and the minus WGSL does not have.**

| Written | Result |
| --- | --- |
| `~x` on an `i32` or `u32` | `~x` on both targets. Its value differs by kind, and the CPU oracle routes it by the static kind as it does the other bit builtins: `~5` is `-6` on an `i32` and `4294967290` on a `u32`. |
| `+x` on a number | `x`. The identity both targets give it, emitting nothing. |
| `-u` on a `u32` | Refused. WGSL defines unary `-` for the signed and float kinds only, and `(-u)` is `no matching overload for 'operator - (u32)'`. The message names both fixes at the operand's own width: `0u - x` / `i32(x)` for a scalar, `vec4u(0u) - x` / `vec4i(x)` for a `vec4u`. |
| `~x` on an `f32`, `+b` on a `bool` | Refused, naming the kinds each takes. |

**One switch clause, several selectors.** TypeScript spells "two labels, one body" as an empty
clause above a full one, and the compiler used to refuse that shape as
`switch case fall-through is not allowed` — the one shape that is *not* fall-through, since
an empty clause has nothing to fall through (a body that does fall through is refused, §14):

```ts
"use typeshade";

export function tier(k: i32): i32 {
  switch (k) {
    case 0:
    case 1: return 10;   // WGSL `case 0, 1: {`   ·   GLSL `case 0: case 1: {`
    case 2: return 20;
    default: return 99;
  }
}
```

The IR carries the selector list, so both CPU engines match on membership.

Three shapes stay refused, and two of them were silent miscompiles.

A **trailing** empty clause has nothing below it to share, and neither target has a label with
no body.

An empty clause above **`default:`** has a body below it, but not one it may join: this
compiler does not put `default` into a selector list (WGSL's grammar would take
`case 1, default:`), so the selector has nowhere to go — and carrying it past the default is
what this refusal exists to stop.
`case 1: default: r = 10.; break; case 2: r = 20.; break;` lowered to `case 1, 2: { r = 20.0; }`
with `default: { r = 10.0; }` beside it, so `f(1)` was 20 on both GPUs and in the oracle where
TypeScript says 10 — with no diagnostic. It now reads:

```
switch case 1 sits above "default:" with no body of its own. A case that should do what the
default does needs its own body; WGSL has no form for sharing the default's.
```

And the mirror image: an **empty `default:` with a clause after it**. TypeScript falls it
through into that clause; both targets run nothing. `default: case 2: return 0;` emitted
`default: { }`, so a selector that matched nothing else left the switch where TypeScript
returns 0. An empty `default:` as the *last* clause does nothing in either language, so it
stays legal.

**A parameter remains a value when rebound.** WGSL inputs are immutable, so a whole-value
parameter write operates on a fresh mutable local initialized from the input (Rule 8.8,
change 0031). For `a = 1.`, a function taking `a: f32` starts with `var a_1: f32 = a;` and
writes `a_1`. Its signature retains `a`, and the caller's argument is unchanged. A same-name
`var a = a;` would be a redeclaration in WGSL, so the scope allocator chooses a distinct
local name, avoiding collisions with another input or a shadowing local. This holds for a number,
a `bool`, a vector and a matrix. An object parameter that its function writes is the caller's
object. A whole write makes the name a local; after a write to the caller's object it is `TS8099`,
not supported yet (change 0142, §70).

Plain and compound assignments and integer prefix/postfix updates use the same copy.
The permitted loop-update forms remain those section 17 describes. A local function that
writes the parameter shares the enclosing body's copy by reference; it never receives a
reference to the caller's input. Throughout that body the copy is an ordinary mutable value,
including component, field or element writes. Parameters with no whole write retain their
read-only place restriction. Resource handles and a kernel function's reference-backed
arrays are not copyable value parameters.

A write through a number, a `bool`, a vector or a matrix parameter (`v.x = …` on `v: vec3`) is
`TS8018`, and its message names the remedy: return the value, and write `[a, b] = f(a, b)` for
more than one (§70). An object parameter of a function of the file or of a namespace takes no
copy: `p.x = v` writes the caller's object, and `p = v` makes `p` a local (change 0142). After a
write to the caller's object, `p = v` is `TS8099`, not supported yet (§70). A write through an object parameter of a method, a constructor, a local function or a
generic function is `TS8018`, not supported yet: `Cannot write through parameter "p": this kind
of function does not take the caller's object yet (change 0142, stage 2). A function of the file
or of a namespace does: move the write there, or return the new value.`

**Three more that now say what is wrong.**

- Calling an entry point is refused. WGSL says an entry point may not be called; the pipeline
  invokes it. The fix is to move the body into a plain function both call.
- `_ = f()` is WGSL's phony assignment: call it, drop the result. It read as `Cannot assign to
  unknown name "_"`. A local named `_` is spelled differently on the target (§62), so it is no
  refusal. Where no local named `_` is in scope, the bare `_` is the phony target, and `_ = 1.`
  (not a call) is still refused. What it buys is that
  the **line** is accepted: a pure call whose result is dropped is then removed outright by the
  optimizer, and one that writes emits as the bare call `g(1.0);`, since WGSL takes a user
  function's dropped result without the phony — which `emit.ts` reserves for a `@must_use`
  builtin. The editor reads the line as the compiler does and draws no `TS2304` on its `_`
  (§19).
- A decimal literal past the f32 range is refused. `1e40` reached the writer, which printed
  `1e+40` — a value no f32 holds, so the shader ran on a number nobody wrote.
- A constant call of a builtin outside its domain compiles (issue #613, change 0156, Rule 11.27).
  `sqrt(-1.)`, `pow(-2., 0.5)`, `log(0.)`, `acos(1.5)`, `normalize(vec2(0., 0.))` and the rest of
  the builtins Tint checks, written in the call or passed through a function, are evaluated when
  the shader runs: the compiler binds an operand to a `let`, so that WGSL does not evaluate the
  call when it creates the shader. `smoothstep` of `f32` operands with equal edges is 1 where `x` is above the edge
  and 0 elsewhere, on every target and on the oracle. A value the oracle gives as a NaN or an
  infinity may differ by device. A module constant or a module variable whose
  initializer is such a call compiles. Each function that reads the constant computes it when the shader runs, and each entry sets the variable first. A call with a run-time argument is no constant and passes, as Tint
  takes it.

**What this deliberately does not reach.**

- **`do … while`.** Not "it has no header": `while (c)` has no header either and is accepted,
  reading its bound from the **condition**. The reason is the loop node. The IR has exactly one
  loop, a top-tested `for`, and a `do … while` runs its body once before the first test, which
  that shape cannot express. Both targets could carry it — WGSL spells it
  `loop { body; break if !(c); }` (wgsl.txt:11554, 11872-11878) and GLSL ES 3.00 has
  `do … while` outright — so what is missing is a bottom-tested `Stmt` kind through all three
  backends and the trip-count analysis. A recorded deferral with a target-independent reason,
  refused with the `while` form to use rather than the catch-all "Unsupported statement".
- **A labelled `break` or `continue`.** Neither target has a label, so `outer:` has nothing to
  name it for. Refused with the two restructurings that work.
- **`>>>`** keeps its refusal for a cast and `>>`: WGSL has no unsigned right shift. `==` and `!=`
  are accepted as aliases of `===` and `!==`, with typed operands and no JavaScript coercion.

## 53. Entry IO: the interpolation an integer varying has no choice about

**An integer varying is `flat`, and the two writers used to disagree about that.** WGSL requires
every integral user-defined IO to carry `@interpolate(flat)` — there is no interpolation for a
`u32` — and the compiler emitted `@location(0) id: u32,` bare. The GLSL writer had always added
the qualifier. So one source described two different programs, and the WGSL half was one Tint
refuses. Measured on Chromium 141 (`chromium_headless_shell-1194`), with the broken-shader
instrument check passing on both compilers first:

| Written | Verdict |
| --- | --- |
| WGSL `@location(0) id: u32` on a vertex output | `integral user-defined vertex outputs must have a '@interpolate(flat)' attribute` |
| WGSL the same with `@interpolate(flat)` | accepted |
| GLSL ES 3.00 `in uint id;` | `'in' : must use 'flat' interpolation here` |
| GLSL ES 3.00 `flat in uint id;` | accepted |

The attribute is derived from the TYPE now, for a scalar and a vector alike, on both writers,
and for both spellings of a varying — a struct field and a bare entry parameter. The parameter
form is its own row: a fragment entry that takes `id: location<0, u32>` and declares no struct
reaches no struct, so rewriting the structs alone left it bare and Tint answered `integral
user-defined fragment inputs must have a '@interpolate(flat)' attribute`. A VERTEX entry's
user-defined parameters are vertex ATTRIBUTES, not varyings, and are left alone.

A field with no attribute is a varying too (Rule 6.6, change 0135): the compiler gives it its
location (§3), and an integer one takes `flat` the same way.

```ts
"use typeshade";

interface VsOut {
  pos: builtin<"position">;
  id: u32;       // @location(0) · WGSL @interpolate(flat) · GLSL `flat out uint id;`
  uv: vec2;      // @location(1) · untouched: a float varying interpolates
}
```

`examples/gallery/id-pick/id-pick.shade.ts` is the gate's evidence, compiled on Tint and on ANGLE.

**`interpolate`, `invariant` and `blend_src` are attributes an author writes.** Each is an
option of `location<n, T, O>`, its third type argument, or of `builtin<"...", O>`, its second
(change 0111, D7; change 0135). A user-defined value that states an option writes its location. The value of `invariant` is `true` or `false`, written or through an alias that the program declares or imports: `type Yes = true`, `{ invariant: Yes }` is `{ invariant: true }`. The values of `interpolate` and `blend_src` are read the same way: `type S = "flat"`, `{ interpolate: S }` is `{ interpolate: "flat" }`, and `type Z = 0`, `{ blend_src: Z }` is `{ blend_src: 0 }`. A member name written as a string is the same member: `{ "interpolate": "flat" }`. The options may be a named type: an alias, an interface, a class of option fields, a generic alias or an intersection. An interface or a class that `extends` another gives the options of the whole chain; a derived type that gives one option a different value is refused. `type Pos = { invariant: true }`, `builtin<"position", Pos>` is `builtin<"position", { invariant: true }>`. An attribute type may be a type alias too, at an entry parameter, an entry result and a struct field: `type L = location<3, vec4>`, `l: L` is `l: location<3, vec4>`, and `type P = builtin<"position", { invariant: true }>`, `p: P` is `p: builtin<"position", { invariant: true }>`. A chain of aliases and an imported alias are read the same way, and a refusal of the written form is the refusal of the alias form. A member that is not an option name, a union of option types, an intersection that gives one option two values, and a form that is not supported yet are refused with `TS8028`. Each sentence is in the rows of "What is refused" (texts X, U, K and C1). All three parse and reach the emitted struct; `@align`, `@size`, `@offset` and
`@ignore` still do not (§2). The decorated form, `@interpolate("flat")`, `@invariant` and
`@blend_src(1)` on a class field or an entry parameter, stays accepted until the release after
the migration release (change 0111, D5).

| Written | WGSL | GLSL ES 3.00 |
| --- | --- | --- |
| `location<1, u32, { interpolate: "flat" }>` | `@interpolate(flat)` | `flat` |
| `{ interpolate: ["perspective", "centroid"] }` | `@interpolate(perspective, centroid)` | `smooth centroid` |
| `{ interpolate: "linear" }`, `{ interpolate: [ …, "sample"] }` | as written | **not supported yet on the WebGL2 tier (Rule 10.3)** — the module has no GLSL half until a lowering exists |
| `builtin<"position", { invariant: true }>` | `@invariant @builtin(position)` | `invariant gl_Position;` |
| `{ blend_src: 0 }` / `{ blend_src: 1 }` at one location | `enable dual_source_blending;` + the attributes | **not supported yet on the WebGL2 tier (Rule 10.3)** — no GLSL lowering of a second blend source exists yet |

The two "not supported yet" rows fail the module CLOSED on GLSL rather than emitting something else:
`emitGlslModule` throws and the module simply has no GLSL text, the way a storage texture
already does. `blend_src` derives the `dualSourceBlending` capability (§50) from the field
itself, so the directive is emitted for any module that declares one. No example carries it:
`adapter.features.has('dual-source-blending')` is false on the gate's adapter, and Tint answers
`extension 'dual_source_blending' is not allowed in the current environment` — so a gate example
would test the adapter, not the emit.

`interpolate` belongs on a `location<n, T>` field. On a `builtin<"...">` it is refused: a built-in value
carries its own rule, and WGSL has no interpolation to give it.

**What is refused, one sentence each.**

| Written | Why |
| --- | --- |
| `ok: location<0, bool>`, or `ok: bool` as a user-defined input or output | a value passed between stages is a numeric scalar or a numeric vector; `bool` is not host-shareable. Send a `u32` and compare it. |
| two members at one location | each slot carries one value. The exception is a dual-source pair, where the slot is the location AND the blend source. Checked after `extends` splices a base's fields in, and across an entry's parameter list as well as a struct. A field of a struct parameter beside a bare parameter, and the fields of two struct parameters, are checked together too: `"fs" puts "s.a" and "b" both at location<0, …>; each slot carries one value.` (a field is named by its parameter) |
| the same `builtin<"…">` twice among the inputs of one entry (parameters and the fields of struct parameters), or twice among the fields of its result struct | an entry takes each built-in once: `"fs" puts "a" and "b" both at builtin<"position">; an entry takes each built-in once.` Two fields of one struct are one diagnostic at the struct: `Struct "VOut" puts "a" and "b" both at builtin<"position">; an entry takes each built-in once.` Tint refuses the module (`'@builtin(position)' appears multiple times as pipeline input`). |
| `x: location<0, f32>` or `x: f32` on a compute entry | a compute shader has no user IO: it reads its work from resources and the built-in invocation ids. Both spellings — a bare parameter and a struct member. |
| `i: builtin<"vertex_index", f32>` | each built-in value has one type, which `WGSL_BUILTIN_TYPES` holds; this one is `u32`. |
| `{ interpolate: "perspective" }` on a `u32` varying | an integer has one interpolation and it is `flat`. Tint: `interpolation type must be 'flat' for integral user-defined IO types`, while GLSL answers from the type and emits `flat` whatever the attribute says. |
| `{ blend_src: 0 }` with no `{ blend_src: 1 }` | a dual-source blend mixes two colours, so both sit at the same location. Stated from the spec: the gate's adapter has no `dual-source-blending` feature, so Tint refuses the directive before reaching the rule. A bare fragment result that writes one `blend_src` is refused by the next row. |
| `{ blend_src: 0 }` or `{ blend_src: 1 }` on a bare fragment result: `fs(): location<0, vec4, { blend_src: 1 }>` | `TS8028`: `The result of "fs" writes { blend_src: 1 }; a dual-source blend mixes two colours, so both sit at the same location<…>. Return a struct that declares { blend_src: 0 } and { blend_src: 1 }.` A bare result is one output, and a dual-source blend needs two. Write the struct pair. The option was dropped with no word (change 0157). |
| a bare `@vertex` result written at a location: `vs(): location<3, vec4>`, with or without options | `TS8020`: `"vs" is a vertex entry, so it returns the position, and a value is the position or a location, never both. The result is written location<3, …>. Return a vec4 for the position, or a struct with a field typed builtin<"position"> and a field typed location<3, vec4>.` |
| `{ invariant: true }` on a bare result that is not `builtin<"position">` of a vertex entry: `fs(): location<0, vec4, { invariant: true }>`, `builtin<"frag_depth", { invariant: true }>` | `TS8010`, as on a struct field: `The invariant option belongs on builtin<"position">: it is WGSL's promise that this position is computed the same way in two pipelines, and no other output has that meaning.` |
| a value of `invariant` that resolves to `boolean`: `builtin<"position", { invariant: boolean }>`, `type B = boolean`, `true \| false` | `TS8028`: `invariant is written "B", which is boolean: it takes the literal true or false, as { invariant: true }. A type that is both does not say which one the program means. Write { invariant: true } for the promise, or write no option.` |
| a value of `invariant` that is another type, or a qualified name that the compiler does not read as a value (a namespace that the file does not declare, a namespace with no such type, `globalThis.X`, a class of a namespace, an enum member): `{ invariant: string }`, `{ invariant: Q.Z }`, `{ invariant: E.A }` | `TS8028`: `invariant is written "string", which the compiler does not read as true or false. It reads the literal true or false, or an alias of one: write { invariant: true }, or write no option.` |
| a value of `invariant` in a form that the compiler does not read yet: a conditional type, a `typeof` query | `TS8028`: `invariant is written "typeof K", which is not supported yet. Write the literal true or false, or an alias of one: { invariant: true }, or write no option.` |
| a value of `interpolate` in a form that is not supported yet: an indexed access, a conditional type, a `typeof` query, an enum member, an intersection (`"flat" & string`), a generic alias (`Id<"flat">`), an optional or a rest element of a pair (`["linear", "centroid"?]`, `["linear", ...string[]]`, `[type: "linear", sampling?: "centroid"]`) | `TS8028`: `interpolate is written "typeof k", which is not supported yet. Write the type as a string, "flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.` |
| a value of `blend_src` that is not the literal 0 or 1, or an alias of one: `{ blend_src: 0 \| 1 }`, `{ blend_src: number }`, an indexed access, an enum member, an intersection (`A & 0`), a generic alias (`Id<0>`) | `TS8028`: `blend_src is written "Z", which is more than one value: it takes the literal 0 or 1. A type that allows either does not say which one the program means. Write { blend_src: 0 } or { blend_src: 1 }.` The other types get `blend_src is written "number", which the compiler does not read as 0 or 1. It reads the literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.`, and a form that is not supported yet (an indexed access, a conditional type, a `typeof` query, an enum member, an intersection, a generic alias) gets `blend_src is written "typeof K", which is not supported yet. Write the literal 0 or 1, or an alias of one: { blend_src: 0 } or { blend_src: 1 }.` A qualified name that the compiler does not read as a value (`{ blend_src: Q.Z }` where the file declares no namespace `Q`, `N.Z` where `N` declares no `Z`, `globalThis.X`, a class of a namespace, a type of a namespace of an imported file) gets the first sentence, in one field and in a pair: the slot sentence of its struct is hidden. A namespace member (`{ blend_src: N.Z }`, or a union with one: `N.Z \| 0`, at any depth: `N.I.B`, or in `declare global`) gets the `TS8014` of the namespace alone: the slot sentence of its struct is hidden, as it is for every refused value. |
| a namespace member as the value of `interpolate`, as a member of a union, or as an element of its pair: `{ interpolate: N.Z }`, `{ interpolate: N.Z \| "flat" }`, `{ interpolate: ["linear", N.Z] }` | `TS8014`: the sentence of the namespace, alone; no sentence of `interpolate` comes with it. Another element of the pair that is no string (`[N.Z, string]`) is a second mistake and keeps its own sentence. |
| a form that is not supported yet where options stand: `Readonly<O>`, `Partial<O>`, `Required<O>`, `Pick`, `Omit`, `Record`, `NonNullable`, `Exclude`, `ReturnType`, `Map`, a `typeof` query, a conditional type, an indexed access, a mapped type, a `class` with a method, a constructor or a private member, a method named like an option | `TS8028`: `"Readonly<O>" stands where options stand, which is not supported yet. Write the options in place, or as a type alias or an interface of option names: { interpolate: "flat" }.` The form has one meaning on the GPU, and the compiler does not read it yet (text X). |
| a type that is no object type where options stand: `true`, `string`, `3`, `any`, `never`, `null`, `void`, `undefined`, an array, a tuple, an enum, a vector, `{ interpolate: "flat" } & vec4` | `TS8028`: `"true" stands where options stand, and it is not an object type. Write the options as an object type: { interpolate: "flat" }.` The options of `location<n, T, O>` are an object type, so the form has no meaning there (text N). In the second argument of `builtin<N, O>` such a type is the value type T. |
| a union of option types: `type O = { interpolate: "flat" } \| { interpolate: "linear" }`, `location<0, vec4, O>` | `TS8028`: `"O" is a union of option types, which is more than one set of options. A union does not say which set the program means. Write one set of options.` (text U) |
| a member that is not an option name, in a named type or in place: `type O = { interpolate: "flat", color: 1 }`, `{ interpolate: "flat", color: 1 }` | `TS8028`: `"O" stands where options stand, and "color" is not an option. The options are interpolate, invariant and blend_src. Remove "color".` A member with no meaning on the GPU is not dropped with no word (text K). |
| an intersection that gives one option two different values: `A & B` with `{ interpolate: "flat" }` and `{ interpolate: "linear" }` | `TS8028`: `"A & B" gives interpolate two values, "flat" and "linear", so no value is both. Write the option once.` The same value twice is one meaning and is read (text C1). |
| an attribute type written in place with options where no entry input or output stands: the result of a helper function or a method, a local or module variable, an accessor, an arrow function, a type assertion, a type parameter constraint | `TS8028`: `"{ invariant: true }" is written where no entry input or output stands, and options mark an entry's input or output. Write them on an entry's parameter, result or struct field, or remove them.` Options mark an entry's input or output, so there they mean nothing, and they are not dropped with no word. |
| a type alias whose target is an attribute type with options, written where no entry input or output stands: the result of a helper function, a local or module variable, an accessor, an arrow function, a type assertion, a type parameter constraint, a member of a union, a type argument, a field typed `P \| undefined` | `TS8028`: `"{ invariant: true }", the options of P, are written where no entry input or output stands, and options mark an entry's input or output. Write P on an entry's parameter, result or struct field, or use a type with no options.` The alias is the attribute type it names (Rule 4.2), so the refusal is that of the written form, and it stands on the alias. |
| a bare `@fragment` result that is a `builtin<…>` WGSL does not give a fragment output: `fs(): builtin<"position">` | `TS8025`, as on a struct field: `Builtin "position" is not a valid fragment output; it is a vertex output or fragment input.` |
| a vertex output and a fragment input that disagree at one location | an interstage slot is one type, interpolated one way, on both sides. Compared in WGSL's canonical form, so `@interpolate(flat)` and `@interpolate(flat, first)` are one answer, and so are `@interpolate(perspective, center)` and no attribute at all. |

The interstage rule is the one that needed somewhere new to live. When both stages share a
struct they agree by construction; two structs — which is what an author writes when the
fragment reads a subset — let them drift, and a `vec2` output read as a `vec3` input emitted
clean WGSL and clean GLSL, with the failure arriving at pipeline creation in a message naming
neither struct nor field. It is a CORE lint rule on the IR, so every authoring surface is
covered at every emit, and the `"use typeshade"` front end runs the same function to point at
the fragment declaration. A vertex output the fragment ignores is fine: WGSL constrains only
the slots the fragment names.

## 54. Derivative uniformity: the control flow a sample may be reached under

**`textureSample` inside an `if` on a fragment input is a shader-creation error, and the
compiler had nothing to say about it.** WGSL's `derivative_uniformity` rule (wgsl.txt:17477-17482)
requires that `textureSample`, `textureSampleBias`, `textureSampleCompare` and the screen-space
derivatives be called from UNIFORM control flow — every invocation of the quad reaches the call,
or none does — because the implicit level of detail is a difference between neighbouring
invocations, and an invocation that did not run has no value to difference against. Its default
severity is `error` (wgsl.txt:1646-1648). `workgroupBarrier` has the same shape for a different
reason: a workgroup where some invocations reach the barrier and some do not waits forever.

Measured on Chromium 141 (`chromium_headless_shell-1194`) and 153
(`chromium_headless_shell-1243`, the build CI installs), IDENTICALLY on both, with the
broken-shader instrument check passing on both compilers first:

| Written | Verdict |
| --- | --- |
| `textureSample` under `if (uv.x > 0.5)` on a fragment input | `'textureSample' must only be called from uniform control flow` |
| the same with `diagnostic(off, derivative_uniformity);` at module scope | accepted | <!-- doc-refs: skip — a Tint measurement of WGSL's own filter, which change 0132 removed from the language -->
| the same with `@diagnostic(off, derivative_uniformity)` on the entry | accepted | <!-- doc-refs: skip — a Tint measurement of WGSL's own filter, which change 0132 removed from the language -->
| `textureSample` under `if (k > 0.5)` on a uniform buffer value | accepted |
| `textureSampleLevel` under a condition on a fragment input | accepted |
| `dpdx` under a condition on a fragment input | `'dpdx' must only be called from uniform control flow` |
| `workgroupBarrier` under a condition on a uniform buffer value | accepted |
| `workgroupBarrier` under `if (id.x > 4u)` on `local_invocation_id` | `'workgroupBarrier' must only be called from uniform control flow` |
| the same, **with** `diagnostic(off, derivative_uniformity);` in the module | still `'workgroupBarrier' must only be called from uniform control flow` | <!-- doc-refs: skip — a Tint measurement of WGSL's own filter, which change 0132 removed from the language -->
| `if (uv.x > 1.) { return … }` above a `textureSample` | `'textureSample' must only be called from uniform control flow` |
| `if (uv.x > 1.) { discard }` above a `textureSample`, and above a `fwidth` | accepted |
| `if (id.x > 4u) { break }` or `{ continue }` in a loop, a barrier below the loop | accepted |
| the same, a barrier in the loop body, below the jump or above it | `'workgroupBarrier' must only be called from uniform control flow` |
| the same, a `textureSample` in the loop body | `'textureSample' must only be called from uniform control flow` |
| the same, a barrier after the loop under a branch on a local the loop writes | `'workgroupBarrier' must only be called from uniform control flow` |
| `if (id.x > 4u) { break }` out of a `switch` case, a barrier after the `switch` | accepted |
| the same, `if (k > 0.5) { break }` on a uniform, or `if (done(i)) { break }` on a helper that compares to one | accepted |
| `workgroupUniformLoad` under `if (k > 0.5)` on a uniform buffer value | accepted |
| `workgroupUniformLoad` after `if (id.x > 4u) { return }`, or in a loop `id.x` bounds | `'workgroupUniformLoad' must only be called from uniform control flow` |
| `workgroupUniformLoad` in the condition `i < id.x + workgroupUniformLoad(&w)` | `'workgroupUniformLoad' must only be called from uniform control flow` |
| `workgroupUniformLoad`, or a `textureSample`, right of `&&` or `\|\|` whose left side reads `id.x` or `uv.x` | `'workgroupUniformLoad'` (or `'textureSample'`) `must only be called from uniform control flow` |
| `workgroupUniformLoad` handed to a helper that writes, right of `id.x > 2u &&`, which the compiler writes as `var _seq0 = …; if (_seq0) { … }` | `'workgroupUniformLoad' must only be called from uniform control flow` |
| the same right of `opaque() > 0.5 &&` or `\|\|`, or in an arm of `opaque() > 0.5 ? … : …`, where `opaque` returns a uniform | accepted |
| `workgroupUniformLoad` in an arm of a `?:` on `id.x` that picks an array, a struct, a matrix or a `vec3f64`, which WGSL writes as an `if`, or a `textureSample` in one on `uv.x` that picks a struct | `'workgroupUniformLoad'` (or `'textureSample'`) `must only be called from uniform control flow` |
| the same on a uniform, or in a `?:` that picks a scalar or a vector, which is WGSL's `select` | accepted |
| a barrier under `if (rw.length > 4u)` on a `read_write` storage array, or in a loop it bounds | accepted |

Every one of those is reported by `createShaderModule`, not only by `createRenderPipeline` — so
the compile gate already runs Tint's own uniformity check on every example, and the acceptance
item asking for a pipeline leg rests on a premise the measurement disproves. There is nothing
to add to the gate.

Three of those rows decide as much as the first. **The filter is the derivative rule's**: a
barrier's requirement is not `derivative_uniformity` and is not filterable, so no filter lifts
it, and no rewrite applies to it either. **A `return` under a non-uniform condition makes
everything after it non-uniform** — those invocations are gone. **A `discard` does not**: the
invocation is demoted to a helper rather than ended, so it goes on contributing the neighbour a
derivative differences against, which is why `discard` beside `fwidth` is the ordinary
antialiased-cutout idiom and `examples/gallery/cutout/cutout.shade.ts` compiles.

**A `break` or `continue` under a non-uniform condition makes the rest of its loop
non-uniform**, the next iterations included: a barrier above the jump is refused as well as one
below it, because on the second iteration the invocations that left are not there. The flow
after the loop is the loop's own again, so a barrier below the loop is accepted. The same holds
for `for`, `while` and `for…of`. A `break` out of a `switch` case makes the rest of that case
non-uniform and nothing after the `switch`, since a case runs once. The environment at the jump
goes where the jump lands, so a local written before a `break`, even a uniform one, reaches the
code after the loop with the value it had there, and a local the loop writes after a
non-uniform jump is non-uniform after the loop. A loop's own condition is a `break` at the top of
its body, so a condition that reads a value the invocations do not share makes the condition
non-uniform from the second iteration on, and a `workgroupUniformLoad` in it is refused. A jump
under a condition the walk cannot classify narrows nothing: no rule refused a barrier beside
one before, and Tint accepts one on a helper that compares to a uniform.

**The right side of `&&` and `||` runs only where the left side lets it**, so a call there is
under a branch on the left side's value: `lid.x > 2 && workgroupUniformLoad(w) > 0` is refused,
and so is a `textureSample` right of a fragment input. A left side the walk cannot classify
narrows nothing, as a jump's condition does not. **So does an arm of a `?:` that WGSL writes as
an `if`**: its `select` takes a scalar or a vector, so a `?:` that picks a struct, an array, a
matrix or a vector of doubles is an `if` and an `else` there, and a call in either arm is under
the condition. A `?:` that picks a scalar or a vector is `select`, which evaluates both arms,
and narrows nothing. Where a helper that writes or can `discard` stands on the right of `&&` or
`||`, or in an arm of `?:`, the compiler writes that operand as an `if` of its own (§26); the walk reads it as
the operator the author wrote, and names it so.

**The compiler rewrites what it can reach (change 0132).** An implicit-LOD sample or a
derivative the walk finds in non-uniform control flow is not the author's to move. The compiler
recomputes, then derives:

1. The hoist point is the latest statement before the call, on the path that reaches it, whose
   control flow is uniform: before the `if` or the `switch`, before the statement that holds the
   `&&`, `||` or `?:`, before the statement that holds a non-uniform `return`, before a loop.
   When the call is in a helper that a non-uniform call site reaches, the hoist point is in the
   caller.
2. The backward slice of the call's operand (the coordinate of a sample, the argument of a
   derivative) is emitted again at the hoist point with fresh names. The original statements
   stay where they are.
3. At the hoist point, `dpdx` and `dpdy` of the recomputed coordinate (`dFdx` and `dFdy` on GLSL
   ES 3.00), or the recomputed derivative itself.
4. Inside the branch, the sample becomes `textureSampleGrad` with those gradients (`textureGrad`
   on GLSL ES 3.00), and a derivative becomes the value computed at the hoist point. A
   `textureSampleBias` multiplies both gradients by `exp2(clamp(bias, -16.0, 15.99))`. A
   `textureSampleCompare`, and a sample of a `texture_1d`, have no gradient form, so the whole
   call is recomputed at the hoist point and its value used inside.
   A `const` or `let` on the way to the call, whose value the recomputation at the hoist point
   holds as a statement of its own, reads that value instead when nothing assigns the variable or
   an input of its value (#2334, #3009). This covers a value that is one sample, with or without a
   swizzle. A value that joins a sample with something else samples again, and so does a
   declaration inside an earlier `if` or loop that the recomputation repeats.
5. A helper between the hoist point and the call is specialized: a copy takes the gradients as
   extra parameters, and the call site that needs them calls the copy. The original stays,
   for its other callers and for host code that calls an exported one.

```wgsl
fn sharp_grad(uv: vec2<f32>, hoist_gx_h0: vec2<f32>, hoist_gy_h1: vec2<f32>) -> vec4<f32> {
  return textureSampleGrad(albedo, smp, uv, hoist_gx_h0, hoist_gy_h1);
}
// in fs, before `if (v.uv.x > 0.5)`:
  let uv_h0 = v.uv;
  let hoist_gx_h1 = dpdx(uv_h0);
  let hoist_gy_h2 = dpdy(uv_h0);
```

The decision whether the rewrite reaches a call runs in `compileTsSource`, before the walk
reports, so `compile()` and the language service say the same (Rule 12.7), and the WGSL writer,
the GLSL writer and the CPU oracle read the rewritten functions (Rule 11.1). The oracle samples
nothing and differences nothing: with `gpuStubs` a rewritten program gives the placeholder it
gave before, and without it the derivative moved to the hoist point throws for an invocation
that skips the branch. No filter keeps a module from the rewrite: change 0132 removed it, and a
written `@diagnostic(…)` or `{ diagnostic: [...] }` is `TS8028` (§7). The rewrite never touches
a barrier or a subgroup call.

**What the compiler says for a call it cannot reach.** The call keeps `TS8052` at the call,
naming the value the control flow depends on, why the compiler could not compute it before the
statement, and what the author can write instead:

```
textureSample() is reached under "VsOut.uv" (a fragment input at @location(0)), which WGSL's
derivative_uniformity rule refuses: the implicit level of detail is a difference between
neighbouring invocations, and one that did not run has no value to difference against. The
compiler could not compute the gradients before the branch: its operand reads "stash", which
the branch writes. Move the call above the branch and select from its result, or call
textureSampleLevel or textureSampleGrad with the level or the gradients you want.
```

The reasons:

| The operand | The reason |
| --- | --- |
| reads `read_write` storage, a `read_write` storage texture, `workgroup` or `private` memory that a function writes | its operand reads "…", which the branch writes |
| depends on an atomic operation | its operand depends on an atomic operation |
| depends on a subgroup operation | its operand depends on a subgroup operation, whose value depends on which invocations run it |
| is computed in a loop without a constant trip count, or with a jump out of it | its operand is computed in a loop whose trip count is not a constant |
| is an argument of a call with no gradient form that fails one of the above | "…" is a depth texture (or a texture_1d), which has no gradient form, and its arguments are computed in the branch |
| changes from one iteration of a loop on the path to the next | its operand changes on each iteration of a loop that not every invocation runs |
| depends on anything else the compiler cannot repeat (a `raw` statement, a write through an `inout` parameter, a call with an effect) | its operand depends on a value the compiler cannot recompute there |

A barrier's sentence is the one below. The sentence names the statement that made the flow non-uniform, and the move that fits it.
Each move compiles on Tint:

| The call is reached | The sentence says it is reached | The move |
| --- | --- | --- |
| under an `if` or a `switch` on the value | under … | out of the branch, or the call hoisted above it |
| right of an `&&` or `\|\|` whose left side reads it | on the right of an && or \|\| whose left side reads … | before the `&&` or `\|\|` |
| in an arm of a `?:` WGSL writes as an `if`, whose condition reads it | in an arm of a ?: whose condition reads … | before the `?:` |
| after a `return` taken under it | after a return taken under … | above the return |
| in a loop whose condition reads it | in a loop whose condition reads … | out of the loop |
| in a loop a `break` taken under it leaves early | in a loop some invocations leave by a break taken under … | out of the loop |
| in a loop a `continue` taken under it cuts short | in a loop where some invocations skip ahead by a continue taken under … | out of the loop |
| after a `break` taken under it out of a `switch` case | after a break out of the switch taken under … | above the break |
| in or after a loop a `return` taken under it leaves | after a return taken inside a loop under … | above the loop |
| after a loop whose condition reads it, which a `return` on a shared value left | after a return inside a loop whose condition reads … | above the loop |

The sentence names the statement whose own condition made the flow non-uniform first. A loop
inside an `if` on the value is reached under that `if`, whatever its bound, and a `break` on a
uniform inside a loop the value bounds leaves the loop's condition as the reason. A barrier's
sentence also names the other way out, a value the whole workgroup shares to branch, return,
break, continue, bound the loop, test on the left side or test in the condition on; a
derivative's names the explicit-LOD sample, and never a filter. The value is named as the author
wrote it: a helper as it is called, `Lim.hit(…)` or `done(…)`, never the name the emit gives it,
and a helper the walk cannot see through by its own name, not as "the expression".

**The analysis is three-valued, and that is the design, not a hedge.** A value is `uniform`,
`non-uniform`, or `unknown`, and the two callers want opposite answers from the same walk:

- A **derivative** is refused only when its control flow is DEFINITELY non-uniform. Anything
  the walk cannot follow — a helper's parameters, a storage read whose index it does not track
  — stays `unknown` and goes through to Tint, which owns the complete rule. A false positive
  here would refuse a program both targets run.
- A **barrier** is accepted only when its control flow is DEFINITELY uniform, with the old
  rules' reach and no more. The rule it replaces refused every `if` and `switch` outright, so
  `unknown` keeps that refusal there and the relaxation can only ever admit a condition the walk
  has proven uniform. Where no old rule refused, `unknown` refuses nothing: a `break`, a
  `continue`, the left side of an `&&` or `||` and the condition of a `?:` narrow the flow only
  when the walk has proven them non-uniform, and a `workgroupUniformLoad` takes `unknown` as a
  refusal only inside an `if` or a `switch` the author wrote (§48).

The seeds are the spec's (wgsl.txt:17870-17883): `workgroup_id`, `num_workgroups`,
`subgroup_size` and `num_subgroups` are uniform, a `uniform` buffer is uniform, a module or
`override` constant is uniform, and every other built-in value and user input varies by
invocation. A call into a USER function is **at least `unknown`, and at most as uniform as the
arguments its RESULT DEPENDS ON**. A barrier under `edge(k)` therefore keeps the conservative
refusal, even for `function edge(x: f32): bool { return x > 0.5 }` on a uniform `k` (#180).
A single-pure-return proof was tried and withdrawn: the callee's pure expression did not prove
that the caller's argument or surrounding control-flow facts were sound. Reference writes and
compound assignments could leave those facts falsely uniform (#1088). A guard against reference
parameters alone did not cover the compound-assignment case. Positive helper proofs remain
deferred until caller origins are accounted for.

Measured on Chromium 156.0.8078.4 / Google SwiftShader on 2026-11-07, with a broken-shader
instrument first: Tint refuses a barrier under `edge(a)` after either `set(a, f32(lid.x))` or
`let a = f32(lid.x); a += 1.`, and under `if (a > 0.5) { if (edge(k)) { … } }` after those writes,
with `'workgroupBarrier' must only be called from uniform control flow`. The uniform-setter and
uniform-compound neighbours compile. Restoring the old floor retains its conservative refusal
for those valid helper conditions too; it does not change the inline analysis.

- Never *more* uniform than the arguments that reach the result. A bare `unknown` laundered a
  definitely non-uniform value, so a one-line
  `function edge(x: f32): bool { return x > 0.5 }` put `if (edge(v.uv.x)) { textureSample(…) }`
  straight past the walk while the same condition written inline was refused. A helper is not a
  policy boundary.
- But no *less* uniform than those either, which is why it is the arguments the result depends
  on and not all of them. `function lightingMode(uv: vec2, mode: f32): bool { return mode > 0.5 }`
  answers from `mode`; `uv` is handed over and never reaches the value. Joining every argument
  refused `if (lightingMode(v.uv, k)) { textureSample(…) }` on a uniform `k`, which Tint
  accepts.

So the call-graph fixpoint computes a **summary** per function — the parameter positions its
return value depends on — and a call site joins the arguments at those positions and no others.
Data *and* control dependence count: `function pick(x: f32, y: f32) { if (x > 0.5) { return 1. }
return y }` returns a value that differs by `x` though no `return` mentions it, so a `return`
carries the parameters of every condition it sits under. The summary is transitive, so
`outer(p, q) { return inner(q, p) }` depends on `q` alone when `inner`'s result depends on its
first parameter alone. A callee with no summary — an extern, a name the walk cannot resolve —
contributes every argument, which is the conservative floor.

It is **flow-sensitive**, which is what makes both thresholds true rather than merely stated.
The environment is threaded in statement order and merged at each branch's join:

<!-- doc-snippets: skip — a fragment, not a unit that compiles; both halves are pinned by src/core/passes/uniformity.test.ts. -->

```ts
const edge = v.uv.x > 0.5;
if (edge) { return textureSample(t, s, v.uv); }   // non-uniform, naming VsOut.uv — the root, not the name (rewritten, or refused when unreachable)

let g: f32 = v.uv.x;
g = 0.25;
if (g > 0.5) { return textureSample(t, s, v.uv); }   // accepted: order decides, and so does Tint
```

An earlier version joined every write to a name regardless of order, and was wrong in both
directions at once: it refused the second program, which Tint accepts, and a copy chain three
deep (`a = b; b = c; c = f32(lid.x)`) settled at `uniform` for a name that is not, so a barrier
under it was admitted though Tint refuses it. A loop body is iterated to a fixpoint, so a value
carried round the loop is seen however long the chain is.

It is **interprocedural**, for the same reason: a barrier at a helper's top level is uniform
only if every call of that helper is. The walk runs to a fixpoint over the call graph, and each
call site contributes two things to its callee — the control flow it is reached under, and the
class of each ARGUMENT, joined per parameter position. Entries start uniform. A helper nothing
calls starts uniform too, on its own terms, because there is no caller to claim anything wrong
about: WGSL analyses such a function by itself, and a pessimistic seed refused a barrier at the
top level of a helper-only module under no branch at all, with no spelling that got it through.

The argument half is what makes the walk read a helper as its callers use it:

<!-- doc-snippets: skip — a fragment, not a unit that compiles; both halves are pinned by src/core/passes/uniformity.test.ts. -->

```ts
export function shade(x: f32, uv: vec2): vec4 {
  if (x > 0.5) { return textureSample(t, s, uv); }   // non-uniform when x was handed v.uv.x
  return vec4(0., 0., 0., 1.);
}
// shade(v.uv.x, v.uv)  → non-uniform, naming VsOut.uv: rewritten, or refused when unreachable
// shade(k, v.uv)       → accepted, and Tint accepts it too
```

Seeding every helper parameter `unknown` regardless of what it was handed let the first of
those through while Tint refused it — the same hole as the helper CONDITION above, read from
the other end. A parameter no call site reached stays `unknown`, which is what leaves a
helper-only module exactly as it was.

**Where a value is read from decides, not what was written into it.** WGSL's rule is per
ADDRESS SPACE, and Tint does not look at the write side at all — it refuses a read of a
`private` variable that nothing in the module writes. The table, every row measured:

| A read of | Class |
| --- | --- |
| a module `let` (`var<private>`) | **non-uniform** |
| `workgroup` memory | **non-uniform** |
| a `read_write` storage binding (`declare let`) | **non-uniform** |
| a `uniform` binding | uniform |
| a read-only storage binding (`declare const`) | uniform |
| a module `const`, an `override` | uniform |
| `workgroupUniformLoad(x)` | uniform, by construction |
| `.length` of a runtime-sized storage array, `read_write` included (WGSL's `arrayLength`) | uniform: the size the host bound, not an element |

`workgroupUniformLoad` is the carve-out and it is load-bearing: with a workgroup read
non-uniform on sight, it is the only spelling left that can carry a barrier — which is exactly
what the builtin is for, since it *is* one value for the whole workgroup with a barrier on each
side. It is the value the CALL produces that is uniform, not the argument. The call itself is
held to the barrier's threshold, for the same reason: a `workgroupUniformLoad` reached where the
walk has proven the flow non-uniform is TS8052, worded as a barrier's, and so is one inside an
`if` or `switch` the walk cannot classify, which the old rule refused (§48).

An earlier round classified those three spaces by the join of every write in the module
instead, on the theory that a location written only constants stays uniform. That refinement is
false against Tint, and it cost four acceptances of programs Tint refuses. The write side does
not enter the answer, so none of that machinery survives.

**A write's target is a computation, not just a place.** `a[u32(x)] = y` makes every element of
`a` depend on `x`, because which element took `y` is what `x` decided — so the index expressions
of a target join the written variable's class, in the walk and in the summary alike.

What it does not reach is stated rather than implied, and kept true of the tree: it runs in the
`"use typeshade"` front end only, where a diagnostic can point at the authoring line, so an
EDSL-assembled module reaches Tint — which owns the complete rule — unchanged; a `raw`
statement's text is opaque to it; an `inout` parameter is not modelled, since the walk answers
a call's result; and return-dependency summaries remain flow-insensitive over locals.
The caller-origin limitations include reference and captured writes, compound assignments, and
reference reads that do not reach parameter dependencies; they remain tracked in
[#1088](https://github.com/typeshade/typeshade/issues/1088). The rollback of the positive helper
proof does not repair these pre-existing analysis limitations.
Both findings in [#180](https://github.com/typeshade/typeshade/issues/180) remain open: `edge(k)`
keeps the unknown floor, and `gate(x, y) { let acc = x * 2.; acc = y; return acc }` keeps `x`
where the same statements inline do not.

**The barrier rule is the spec's now, not a stricter one.** It used to refuse every `if` and
`switch`, and `workgroupUniformLoad` kept that rule until proposal 0008. `if (k > 0.5)` on a
uniform buffer value is accepted by Tint, and is accepted here, for both — which is the shape a
kernel branching on a dispatch-wide flag needs. What is still refused is a branch on a value the
invocations do not share, and a branch this compiler cannot read, which keeps the old answer.

**No switch.** Change 0132 removed the filter: the stage call's `{ diagnostic: [...] }` option,
the decorated `@diagnostic(…)` and the ambient `diagnostic` declaration. The filter did not fix
the program. It told Tint to accept a sample whose result WGSL calls indeterminate in
non-uniform control flow, and GLSL ES 3.00 calls undefined. The compiler's rewrite above makes
the same program defined, and the author writes nothing for it (Rule 1.4, Rule 8.5). A written
filter is refused in the change that removed it, with no warning release, since no published
version had it (§7):

```
"@diagnostic(…)" is not a decorator the compiler reads (Rule 6.7). Delete it: the compiler
rewrites each implicit-LOD sample or derivative it can reach (Rule 8.5) and reports each other
one with TS8052 and the reason. "typeshade migrate" deletes it.
```

A `{ diagnostic: [...] }` option was written on a stage call, which is itself refused since
change 0140 (§3). The refusal of the call names the option too:
`The attribute takes no options: delete "diagnostic: [...]"`.

`typeshade migrate` deletes a `@diagnostic(…)` decorator and a stage call's `diagnostic` option. The
front end emits no `diagnostic(...)` directive, and `CompileTsSourceResult` has no
`directives` member. `ModuleDecl.diagnostics` stays for a module the IR builder assembles
(`typeshade/core/ir`), which no `"use typeshade"` form reaches.

```ts
"use typeshade";

declare const t: texture_2d<f32>;
declare const s: sampler;
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}

@fragment
export function fs(v: VsOut): vec4 {
  if (v.uv.x > 0.5) { return textureSample(t, s, v.uv); }   // rewritten: textureSampleGrad
  return vec4(0., 0., 0., 1.);
}
```

`examples/gallery/sample-branch/sample-branch.shade.ts` is the gate's evidence for the rewrite: two samples under a
branch on a value between stages, `v.uv`, in two helpers, both rewritten to `textureSampleGrad`
with the gradients computed before the `if`, and compiled on Tint and on ANGLE with no
`diagnostic(...)` line. A sample under a `uniform` condition sits beside them, left as written.
`examples/gallery/capsule-corp-namek-class/capsule-corp-namek-class.shade.ts` has six derivatives in `Terrain.shade`, under an
`else if` on a ray hit, which the rewrite reaches with one recompute of `dirt`.

GLSL ES 3.00 has no refusal: an implicit derivative in non-uniform control flow is undefined
there rather than refused (glsl-es-300.txt:3751-3752). The rewrite runs on the shared IR, so the
GLSL text changes with the WGSL, `textureGrad` with `dFdx` and `dFdy` before the branch in place
of `texture` inside it, and the GLSL result becomes defined too.

## 55. `random(seed)`: a hash of its seed, and what a driver does to it

**`random(seed)` is a pure function of its seed, and is the one name here that neither language
gives.** WGSL has no random built-in at all, and ECMAScript's `random` is a MEMBER of `Math`
that takes no seed — a free `random` beside it is a different name under the language design
rules' 2.1(b), and it carries its own §9.3 row in the extension table with `mod` and `fill`. It
takes an `f32`, a `vec2` or a `vec3` and answers an `f32` in the range [0, 1].

```ts
"use typeshade";

export function noise(t: f32, uv: vec2, p: vec3): vec4 {
  const a = random(t);    // an f32 seed
  const b = random(uv);   // a vec2 seed
  const c = random(p);    // a vec3 seed
  return vec4(a, b, c, 1.);
}
```

Nothing is drawn from a stream: there is no state, so one seed is one value everywhere in the
module and on every invocation of every frame. That is the property the name is for — a value
that stays put while the camera moves — and it is also, today, the property it does not have on
a GPU. The two paragraphs below say why.

```ts
"use typeshade";

export function cell(uv: vec2): f32 {
  return random(floor(uv * 8.));   // one value per 8x8 cell
}
```

**What is emitted**, measured on this tree, is the sine hash the shader-toy idiom made common:

| Written | WGSL (the GLSL ES 3.00 text is the same with `vec2`/`vec3` spelled GLSL's way) |
| --- | --- |
| `random(x)` on an `f32` | `fract((sin(x) * 43758.5453123))` |
| `random(uv)` on a `vec2` | `fract((sin(dot(uv, vec2<f32>(12.9898, 78.233))) * 43758.5453123))` |
| `random(p)` on a `vec3` | `fract((sin(dot(p, vec3<f32>(12.9898, 78.233, 37.719))) * 43758.5453123))` |

A `vec2` and a `vec3` seed are dotted into one `f32` first, so all three are the same one-argument
hash. There is no `random` call in the IR: the front end expands it where it stands, so
`isKnownIntrinsic('random')` is false and there is no `INTRINSICS` row to read an accuracy
off. The nodes it leaves behind carry the author's span, so the debugger and every
diagnostic still point at the `random(x)` that was written, not at the `sin` inside it.

**The seed is an `f32`, a `vec2` or a `vec3`, and the editor cannot hold you to that.** The
declaration reads `random(seed: f32 | vec2 | vec3): f32`, which is what the compiler enforces:

| Written | Verdict |
| --- | --- |
| `random(s)` on a `u32`, an `i32` or an `f64` | `TS8003 random(seed) seed must be f32, vec2, or vec3; got u32.` (and `i32`, `f64`) |
| `random(v)` on a `vec4` | the same sentence with `vec4`, and TypeScript's own `Argument of type 'vec4' is not assignable to parameter of type 'f32 \| vec2 \| vec3'` |
| `random(3)` | accepted: an integer literal in a float position is an `f32` (the language design rules' 5.1, and §13 here), so this is `random(3.)` |
| `random()` | `TS8019`, one sentence naming the three shapes; `Math.random()` with no seed does not compile either |

The `vec4` row is the only one TypeScript itself reports. **Measured** through the language
service: the scalar brands are OPTIONAL properties — `type f32 = number & { readonly [f32Tag]?: true }`,
and the same shape for `i32`, `u32` and `f64` — so every branded scalar is structurally
assignable to every other and a `u32` argument satisfies an `f32` parameter. `vecTag` is
REQUIRED and carries the arity, which is why the vector arm is checked while you type and the
scalar arm waits for the compile. Naming the parameter `f32` rather than `number` did not change
that; it changed what the declaration and the hover SAY, so they now say what the refusal says.

**The result is driver-dependent, which is a defect and not a caveat.** WGSL bounds `sin` to
2⁻¹¹ absolute error on [-π, π] and does not bound it at all outside that range — and outside is
where this hash lives: a `vec2` seed over an 8×8 cell grid reaches `sin` with an argument of up
to about 640, and the determinism report (§38) already lists `sin` in the absolute-error column for that
reason. Multiplying by 43758.5453123 and taking `fract` turns that error into a different
answer, not a nearby one. Measured:

| Seed | `sin` exact | `sin` moved by 2⁻¹¹ |
| --- | --- | --- |
| `random(0.5)` | 0.9642 | 0.3306 |
| `random(12.)` | 0.3497 | 0.7161 |

[#181](https://github.com/typeshade/typeshade/issues/181) measures the emitted expression against
the f64 CPU oracle at up to **0.8078** apart on a [0, 1) range, with Tint and ANGLE agreeing with
each other and both parting from the oracle. So "the same seed always gives the same value" is
true of the IR and false of a GPU. What was measured is that the two targets agree with each
other and neither agrees with the reference; what is NOT measured, and is what the missing bound
permits, is that a third driver's `sin` answers differently again — the specification gives no
promise to hold it to. Nothing in the front end says any of this, which is the Appendix B row
this section is named in, against the language design rules' 12.6.

The range has a second edge, from the same tree's determinism report: WGSL's `fract` is
`x - floor(x)`, which gives 1 or 1 - 2⁻²⁴ for a tiny negative `x`, so [0, 1) is the intent and
1.0 is reachable. Compare against a threshold, do not divide by `1. - random(s)`.

**#181 replaces the implementation with an exact integer hash**, murmur3's `fmix32` over a
counter, chosen in a bake-off of eight candidates run on Chromium for real: every 32-bit integer
candidate is bit-exact across WGSL, GLSL ES 3.00, the oracle and the CPU codegen, and
`fract(sin())` is the only one that fails even under a hashed seeding. The same change gives
`Math.random()` a meaning — a host-seeded per-invocation draw, ECMAScript's own contract for the
name — so that the two names become two operations rather than one hash and one dead spelling.
Until it lands, `random(seed)` is what this section says it is.

## 62. A name a target reserves

Each of the two shading languages reserves a vocabulary of its own, and a name that lands on
one used to reach the author as a line number in text they never wrote:

```
glsl: fragment: ERROR: 0:16: 'half' : Illegal use of reserved word
```

That was a struct field named `half` ([#103](https://github.com/typeshade/typeshade/issues/103)).
Since change 0070 a name a target reserves is **spelled differently on that target**, and is no
refusal. Every declaration may use a name TypeScript accepts: a local, a parameter, a module
constant, a module variable, a binding, an override, a struct, a field, a helper function and an
entry point. Each writer gives a name its target cannot spell a fresh spelling, `half_` and then
`half_1`, and rewrites every reference with it. The authored IR, CPU values, diagnostics and
debugger keep the source name.
On GLSL, an entry input or output whose name equals a module-scope name, and a module name `_ret`, also
take a fresh spelling, since a GLSL stage declares them at one scope; the WGSL keeps the authored name.
A fragment output field named like a fragment input, a module value, an emitted helper function, a struct or a uniform block type of the same stage also takes a fresh spelling of its own (`v` gives `v_out`); the vertex-to-fragment link stays by name, and an entry function's name does not count.
An entry parameter named like a struct of the module takes a fresh spelling on both targets: `P` gives `P_`. The parameter would otherwise hide the type and the constructor of the struct in its entry. `emitted` in the reflection says `P_`.
GLSL also reserves a name that starts with `gl_`, `webgl_` or `_webgl_` and a name that holds two consecutive underscores. An authored name of that shape is spelled `ts_webgl_x_` (`ts_gl_x_`, `x_y_`). A name the writer makes itself never has that shape: the vertex input of `_x` is `a0_x`, and the output of a field `gl` is `ts_gl_out`. A host-owned binding or struct field of that shape is refused, since the host names it. A host-owned binding named `_ret` keeps its name, and the fragment output takes `_ret0`.
A GLSL vertex input is spelled `a_` and its name. It takes a fresh spelling when a vertex output, a module name or another input has that name.
The input `x` beside an output field `a_x` is `a_x0`. The output keeps its name, since the fragment input links to it by name.
Two vertex inputs that share an authored name take two names. A parameter `x` and a field `x` of a struct parameter are `a_x` and `a_x0`.
A fragment entry has one location input of a name (`TS8010`), since a value between stages is linked by its name. The host binds a vertex input by its location and a fragment output by its index.
A bare uniform of a WebGL2 pass program has a block type named `_PhU_` and its name. A name with a leading underscore gives a block name that GLSL can spell: `_x` gives `ts_PhU_x`.
The host reads that name from the program.
A module-owned `uniform<P>` binding `a` is spelled on GLSL as the struct `P`, declared once with the other structs of the stage, and one std140 block that has no instance name and holds the binding: `layout(std140) uniform a_block_ { P a; };`. The block is named `<binding>_block_`, or a fresh spelling when that name is taken, in the sorted order of the authored binding names, and one name serves both stages. Two bindings of one struct then declare two blocks, and the body of a function still reads `a.k`. `reflect()` and the manifest carry the block name as `glslBlock` (Proposal 0178). A host-owned `std140-block` binding keeps `layout(std140) uniform <Struct> { … } <name>;`, since the host names that block, and its `glslBlock` is the struct name.
A uniform that is a vector or a matrix of doubles is held like a `uniform<P>`, because the lowering makes its type a struct (§39): `declare const eye: uniform<vec2f64>` is `layout(std140) uniform eye_block_ { DF64Vec2 eye; };`, so a function can take `eye` whole and a program can hold two such uniforms.

```ts
"use typeshade";

interface Vertex {
  pos: builtin<"position">;
  half: vec2; // WGSL keeps `half`; the GLSL spells it `half_` in both stages
}
```

**The host still binds by the name written.** Reflection and the manifest record each emitted
spelling beside the authored name: `emitted` is the WGSL spelling, and a binding and an override
also carry `emittedGlsl`, which equals `emitted` where the two agree (§69) and is present on every binding but a sampler, since the GLSL declares no uniform for one: it fuses the sampler into the uniform of its texture, which `reflect().samplerPairs` names for each entry, texture and sampler that the entry's calls pair, where the GLSL of that entry declares the uniform (Proposal 0175). A vertex attribute carries `emittedGlsl` too, the name the GLSL vertex shader declares for it: `a_` and its name, or the fresh spelling of the cases above, which the writer decides and `reflect()` and the manifest read from it (Proposal 0175). So does each varying of an entry, the field that carries `interpolate`: the name that the GLSL shader declares for it (`out` in the vertex shader, `in` in the fragment shader), such as `class_` for `class` or `tint_` for `tint` beside a module constant `tint`. Each stage names its own side. GLSL links a varying by name, so a vertex output and a fragment input at one location that carry different names, a struct field `uv` and a loose parameter `tex`, do not link on WebGL2. A builtin, a vertex input (see the attribute), a fragment output and a field of a `@compute` entry carry none. Where the GLSL tier refuses the shader of an entry, as it refuses `linear` interpolation, the writer declares no name, and the attribute or the varying of that entry carries no `emittedGlsl`, and the varying keeps its `interpolate`: the record never states a name that no shader declares (Proposal 0175).
The runtime looks up a binding, an override and an entry by the
authored name and uses the emitted one with the target. A host-owned binding and the fields of
its struct keep their names, since the host names them; one its target cannot spell is refused
with a clear error.

**The name that is spelled is the one the emit carries.** A class's static field is `Cls_K`, a
namespace's member is `Ns_K`, an inherited field is `Cls_super_Base_member`: the flattening is
what a backend sees, so that is the name a target is asked to spell.

**The optimizer's temporaries never take an author's name.** The optimizer binds a repeated value to a name of
its own: `_cse0`, `_lc0`, `_licm0` or `_gv0`. That name differs from each author name its function sees. These
are locals, parameters, entry fields, module constants, module variables and uniforms. So
`_cse0 + st[2] * st[3]` reads the author's `_cse0` on both targets, and the program draws the CPU's value.

**A helper the compiler adds is not hidden by an author name.** The compiler adds a helper where a
`smoothstep` has an edge it cannot prove constant (`_smoothstep_f32`, `_smoothstep_vec2`) and, on WGSL,
where a `mod` operand holds a call (`_mod_f32`). It chooses that name for the module, so it takes a name that
no declaration in the emitted module has: no module name, and no parameter, local or entry field of any
function. Without that, `let _mod_f32 = 0.25;` beside such a `mod` hid the helper at its call site, and Tint
refused the shader. A helper whose name is fixed keeps it: an author module constant, module variable, helper
function, non-host struct, local or parameter of that spelling takes a fresh GLSL spelling (`_idiv_`; Rule
3.2). The WebGL2 compute emulation declares `_phLoad`, `_phStore` and the names that begin `_phx_` (`_phx_pc`,
`_phx_run`, `_phx_wg`, `_phx_ln`, `_phx_t0`). A module constant, module variable, helper function, non-host
struct, non-host uniform binding, or texture, sampler or storage-texture binding with a name that begins `_ph` or `_Ph` is spelled `ts_phx_wg_` on GLSL. WGSL,
the CPU oracle and the diagnostics keep the authored name, and the record of the pass program names a uniform or a texture binding
as written. An override of such a name (`_phx_pc`) is spelled `ts_phx_pc_` in every GLSL program. The host sets it by
the authored name, and the program's record gives the spelling (`emittedGlsl` of the manifest's `overrides`).

**A target the module never reaches is not asked.** A compute entry has no GLSL vertex or
fragment text of its own (Rule 10.3). On WebGL2 the program runtime runs it as its pass program
(Rule 11.8, Rule 8.24, change 0054). So a field `half` keeps its name in every text the module
emits. `examples/gallery/array-length/array-length.shade.ts` carries exactly that field, so Tint
accepts the name on every gate run.

**What is spelled.** WGSL spells afresh a keyword or reserved word, a name containing `$`, one
beginning with `__`, and `_`. GLSL ES 3.00 spells afresh its reserved words, the `gl_` prefix, a
name containing `__`, and a non-ASCII name. The allocator avoids authored names and generated
names, so `target` cannot land on an existing `target_` or `target_1`. A helper function whose
name a target predeclares, a built-in function such as `fract` or a type such as `f32`, is renamed
by that target's writer as well, to `fract_`, with every call through it (§10). A module-scope
name that a target predeclares takes a fresh spelling on that target. It would otherwise hide the
predeclared name in the whole module. On GLSL these names are the built-in functions. The text
`uniform sampler2D sqrt;` refuses the call `sqrt(x)` of a lifted constant, so a binding `sqrt` is
`sqrt_`. An entry named like a WGSL predeclared name does the same: `fn fract` as an entry would
hide the builtin `fract` that `random(p)` expands to. A binding that the host does not own takes a
fresh spelling when it is named like another module name. A kernel array parameter is such a
binding. The same holds for a binding named like a name the GLSL writer declares (`_sfetch`, `_idiv`, `_popcnt`).
An entry parameter of such a name takes a fresh GLSL spelling too, in every stage.
An entry struct field of such a name takes one on a varying, the same on both sides.
An entry struct field named like a GLSL built-in function (`sqrt`, `mix`, `texelFetch`) takes one as
an entry parameter does. Otherwise `in float sqrt;` hides the function where the stage calls it.
`emitted` in the reflection says the spelling. A local or a helper parameter named like a builtin
its function calls takes a fresh spelling for the same reason.
So does a local or a helper parameter named like a name the GLSL writer declares (`_sfetch`, `_idiv`).
A kernel local of such a name, `typeshade_frag_pos` too, keeps the WebGL2 tier.
A kernel scalar parameter named like
a field that the call's WGSL args struct holds loses the WebGPU tier. `_start` loses WebGL2 too.
The other tiers run it. A module-scope name or kernel parameter named `_dispatch` takes a fresh GLSL spelling.
The WebGL2 host sets that uniform by name. A local, a helper parameter, an entry parameter or an entry struct field of that name keeps it. GLSL ES 3.00 spells every entry
`main`.

All three spellings of a struct are read — a `class`, an `interface` and a `type` alias are one
struct to the emitters, so they are one struct here.

**Both lists are the target's own, measured on the compiler that receives the text.** WGSL's are
the 26 keywords and 146 reserved words of the spec, transcribed from its source; GLSL ES 3.00's
are read off ANGLE's version-gated lexer at shader version 300, which is what a WebGL2 context
gives. Measured in Chromium, through the compile gate's instrument:

| Written | WGSL on Tint | GLSL ES 3.00 on ANGLE |
| --- | --- | --- |
| a field or constant named `half` | accepted | `'half' : Illegal use of reserved word` |
| a local named `as` | `'as' is a reserved keyword` | — |
| a local named `discard` | `expected identifier for variable declaration` | — |
| a name named `filter` | `'filter' is a reserved keyword` | `'filter' : Illegal use of reserved word` |
| a local named `__x` | `identifiers must not start with two or more underscores` | — |
| a function, a parameter, a local, a field or a module variable named `scale$`, `$a`, `k$` | `invalid character found` | — |
| a name named `input`, `sample`, `image2D` | accepted | `Illegal use of reserved word` |
| a name named `gl_Scale` | accepted | `'gl_' : reserved built-in name` |
| a name named `a__b` | accepted | `identifiers containing two consecutive underscores (__) are reserved` |
| a name named `buffer`, `packed` | accepted | accepted |
| a name named `shared`, `with` | `is a reserved keyword` | accepted |

The last two rows are why each list is read from its own target's authority rather than from
one merged vocabulary. `buffer` and `shared` become GLSL keywords in ES 3.10 and `packed` is
reserved in ES 1.00, so spelling any of them afresh at 300 would rename a name a WebGL2
driver compiles — while `shared` and `with` are WGSL reserved words, which is what the WGSL column
says and what Tint enforces.

A function or a global that the host's shader text supplies (§79) keeps one rule of its own: its name is the
contract with that text, so it takes no `half_1`. Where a target reserves or predeclares the name,
it is the authored name with `_` after it, and another name of the module that meets it gives way, except a name that the compiler cannot change, such as an entry's or a binding's, which is refused.

## 63. An array's methods

An array has eleven of the methods of ECMAScript's `Array.prototype`, and `slice()` with no
argument. Each runs as TypeScript runs it (Rule 8.18). They work on an `array<T, N>`, and all but `map` on a
runtime-sized storage array and on a kernel function's array too (§65). Before this section
every method of an array was `TS8099 JS Array method ".map" is not a shader op`.

| Written               | Its value          | What it does                                                          |
| --------------------- | ------------------ | --------------------------------------------------------------------- |
| `xs.map(f)`           | `array<R, N>`      | `f(value, index, array)` for each element; `R` is what `f` returns    |
| `xs.forEach(f)`       | nothing            | `f(value, index, array)` for each element, as a statement             |
| `xs.some(p)`          | `bool`             | whether `p` holds for an element, stopping at the first that passes   |
| `xs.every(p)`         | `bool`             | whether `p` holds for every element, stopping at the first that fails |
| `xs.reduce(f, init)`  | the type of `init` | `acc = f(acc, value, index, array)` from `init`, left to right        |
| `xs.reduce(f)`        | `T`                | the same, starting from the first element, on an `array<T, N>`        |
| `xs.fill(v)`          | `xs`               | stores `v` into every element (change 0079), and gives the array back |
| `xs.findIndex(p)`     | `i32`              | the first index where `p` holds, or `-1`                              |
| `xs.findLastIndex(p)` | `i32`              | the last index where `p` holds, or `-1`                               |
| `xs.indexOf(v)`       | `i32`              | the first index where the element `=== v`, or `-1`                    |
| `xs.lastIndexOf(v)`   | `i32`              | the last index where the element `=== v`, or `-1`                     |
| `xs.includes(v)`      | `bool`             | whether an element is `v` by SameValueZero: a NaN finds a NaN         |
| `xs.slice()`          | `array<T, N>`      | a new array with the same elements (change 0142)                      |

```ts
"use typeshade";

class Light {
  pos: vec2;
  radius: f32;
  power: f32;
}
declare const lights: storage<array<Light>>;
declare const out: storage<array<f32>, "read_write">;

function sq(x: f32): f32 {
  return x * x;
}

@compute([64])
export function main(gid: builtin<"global_invocation_id">) {
  const p = vec2(f32(gid.x) / 64., 0.5);
  const weights: array<f32, 4> = [0.1, 0.2, 0.3, 0.4];
  const scaled = weights.map((w, i) => w * f32(i + 1));
  const total = scaled.map(sq).reduce((acc, w) => acc + w, 0.);
  const lit = lights.some((l) => distance(l.pos, p) < l.radius);
  let glow = 0.;
  lights.forEach((l) => {
    glow += l.power / (1. + distance(l.pos, p));
  });
  out[gid.x] = glow * total + (lit ? 1. : 0.);
}
```

**The function.** A method takes its function the way a function that takes a function does
(§14): it takes any function value. That is a function by its name, an arrow function or a
function expression written in the call, or a function held in a variable, a field or an element,
the result of a call, or a choice (`c ? sq : cube`). It is
handed the element (`value`), the element's `index`, an `i32`, which is the type an unannotated
counter has (Rule 7.5), and the `array` itself, and for `reduce` the running value first. It
may leave parameters off at the end, as TypeScript allows, and a function the file declares may
take fewer than the method passes: `scaled.map(sq)` hands `sq` the element alone. One that
writes no return type returns what its body does (Rule 8.19). What it captures, the call passes,
by reference where it writes it: `glow` above. `reduce`'s running value has the type of the
function's first parameter where that is written, and otherwise the type of the value to start
from. A `0` nothing declares an integer is an `f32` there (Rule 5.1), and an `f64` where the
function gives a double back: `ds.reduce((acc, d) => acc + d, 0)` over an `array<f64, 4>` is an
`f64`.

**What it lowers to.** Each call is a call of a function of the module, made once for each array
type and function handed over: a counted loop over the indices that calls the function, which
`some` and `every` leave at the first element that decides them.

```wgsl
fn array_map_sq(scaled: array<f32, 4>) -> array<f32, 4> {
  var out: array<f32, 4>;
  for (var i: i32 = 0; (i < 4); i = (i + 1)) {
    out[i] = sq(scaled[i]);
  }
  return out;
}

fn array_forEach_main_f_2(glow: ptr<function, f32>, p: vec2<f32>) {
  for (var i: i32 = 0; (i < i32(arrayLength(&lights))); i = (i + 1)) {
    main_f_2(glow, p, lights[i]);
  }
}
```

A method call is an expression and a loop is a statement. A function is a call anywhere a call
may stand, in an argument, on the right of `&&`, or in a loop's condition, where no loop could
be written in place, and every target and the CPU oracle run one already.

**The array is read as it goes, as TypeScript reads it.** An element the function writes before
the loop reaches it is read with the write:

- a module variable, a module constant or a binding is read in place, `lights[i]` above;
- a variable the function captures is read through the parameter the loop takes for it, which
  is the one the function writes through when it writes it (Rule 8.18): a running sum
  `xs.forEach((x, i) => { xs[i + 1] += x; })` adds each element into the next, as in TypeScript;
- any other array is passed by value, since nothing can write it while the loop runs.

An index on the way to the array, `cells[k].xs.some(…)`, is read once before the loop, as
TypeScript reads the receiver once.

**Where it differs from TypeScript** (Rule 7.2): `index` is an `i32` where TypeScript passes a
`number`, and `map`'s value is an array value that a `const` holds. An array of values is new, as in
TypeScript, and an array of objects follows rules 3 and 4 of §70.

**Refused, each naming what to write:**

- the other methods of `Array.prototype` (`filter`, `find`, `slice(1)`, `push`, `sort`, …): an
  array's length is fixed, so a change of length is a loop, `for (const x of xs)` (§17); only
  `xs.slice()` with no argument copies the whole array. `find` gives `undefined` where nothing matches, which no shader value is:
  `findIndex` is the fix. One exception: `out.push(v)` on a kernel function's array
  parameter, inside its loop, appends in the order of the iterations (§65, change 0078), and, for
  the array a function makes and returns, in a `for`, `for…of` or `while` loop of it, and not in a `do … while`, which stays refused (§65, change 0114);
- `map` on a runtime-sized array, whose value would be an array with no size, which exists only
  in storage: `forEach` storing into a storage binding, or into a kernel function's array, is
  the fix;
- `reduce` with no value to start from on a runtime-sized array, which may be empty, where
  TypeScript throws a `TypeError` and a shader cannot throw;
- a function that takes the array itself from a runtime-sized one, which no function can take:
  it reads the binding by its name instead;
- a second argument to `map`, `forEach`, `some` or `every` (`thisArg`), since an arrow function
  reads the `this` around it already;
- every refusal Rule 8.18 makes of a function handed over: one that does not fit, a builtin or a
  generic function by its name; and a `map` whose function returns
  nothing, and a `forEach` whose value is used.

`sum(xs)`, `any(xs, p)`, `all(xs, p)` and `none(xs, p)`, the folds §27 once named, were removed
(change 0112): write `xs.reduce((a, b) => a + b)`, `xs.some(p)`, `xs.every(p)` and `!xs.some(p)`.
`zip` stays, unrolled, since no ECMAScript form builds an array from two.

**An array built with a constant length (change 0114, S2).** Three of ECMAScript's
constructors build an `array<T, N>` when the length `N` is a constant: an integer literal, a
module constant or a constant of no fixed type (Rule 5.1). Arithmetic over those is a constant too:
`new Array(A * B + 1).fill(0.)`, with `const A = 4` and `const B = 3`, is an `array<f32, 13>`.
Each place takes these lengths:

| Length                                                    | Local or `return` | Class field with no written type | `N` of a written `array<T, N>` |
| --- | --- | --- | --- |
| an integer literal, `4` | yes | yes | yes |
| a constant, `A` or `const U: u32 = 12` | yes | yes | yes |
| a constant of a namespace, `LIMITS.a` | yes | yes | yes |
| arithmetic or bit operators over those, `U / 5` as a `u32` | yes | yes | with a name: `const N = U / 5` |
| a member of an enum, `Lanes.four` | yes | yes | yes |
| any other constant expression, `Math.max(A, B)` or `u32(4)` | yes | no: write the type | no |

The class field column holds for `new Array(N).fill(v)` and `new Float32Array(N)`; a field takes no
`Array.from` yet. It reads a constant whose own value is one of the first four rows. Each step of a
field's length is a whole number that its type holds without wrapping, so `A / 8 * 2` needs a written
type there. A length that is 0 or fractional is refused in each place.

**A constant names the length where the type is written (change 0215).** `array<T, N>` takes the value of the
constant `N` in every place that takes a written type: a binding, a workgroup variable, a parameter, a result, a
local, a field and an alias.

```ts
"use typeshade";
const A = 4;
const B = 3;
const SIZE = A * B + 1;
declare const weights: uniform<array<vec4f, SIZE>>;

function clear(xs: array<f32, SIZE>): void {
  for (let i = 0; i < xs.length; i++) xs[i] = 0.;
}

export function f(): f32 {
  const xs = new Array(SIZE).fill(1.);
  clear(xs);
  return xs[0] + weights[2].x;
}
```

Each `SIZE` is 13, and the emitted WGSL and GLSL hold that number. The constant may be imported, also from a plain
TypeScript file (§68). A `type` that is a number, `type Four = 4`, is a length too. An expression in the type,
`array<f32, A * B>`, does not parse as TypeScript: give the value a name. A function that only reads its
array needs no written type: `function sum(xs) { … }` is made once for each length.

`typeof N` is a length where TypeScript gives the constant a literal type (`const N = 4`). The type of `SIZE` is `number`, which holds
every number, so `typeof SIZE` is refused.

A length is refused with the step that is no proof of one value:

| Written | The reason in `TS8002` |
| --- | --- |
| `let n = 4`, or a parameter | it can have more than one value |
| `const N = 5 / 2` | `5 / 2 is 2.5, and each step of a length is a whole number` |
| `const N = U - 13` with `const U: u32 = 12` | `12 - 13 is -1, which u32 does not hold` |
| `const N = A - 4` | `it is 0, and an array with no elements is not supported yet` |
| `const N = Math.max(A, B)` | `"Math.max(A, B)" is not supported yet in the length of a written array type` |
| a constant and a type of one name | it has two meanings |
| an override outside the outer size of a workgroup array | the host can change it (§24) |

In the editor the name is a use of the constant: hover, go-to-definition, find references and rename read it.

| Written                        | Its value       | What it holds                                                 |
| ------------------------------ | --------------- | ------------------------------------------------------------- |
| `new Array(N).fill(v)`         | `array<T, N>`   | `N` copies of `v`; `T` is the type of `v`                     |
| `new Float32Array(N)`          | `array<f32, N>` | `N` zeros of `f32`                                            |
| `Array.from({ length: N }, f)` | `array<R, N>`   | `f(undefined, i)` for each index `i`; `R` is what `f` returns |

```ts
const weights = new Array(16).fill(0.5);                  // array<f32, 16>
const zeros = new Float32Array(4);                        // array<f32, 4>
const ramp = Array.from({ length: 8 }, (_, i) => f32(i)); // array<f32, 8>

class Layer {
  weights = new Array(16).fill(0.); // a class field's size comes from its initializer
}
```

The editor's hover shows the sized type, `const weights: array<f32, 16>` and
`(property) Layer.weights: array<f32, 16>`. `fill` gives back the array it fills, as
ECMAScript's `Array.prototype.fill` does, so `new Array(N).fill(v)` is that array. A value with a
call in it is computed once, as ECMAScript computes it, and the copies are stored by a function of
the module (`array_fill`). `Array.from` hands its function `undefined` and the index, an `i32` as
`map` hands it, and the call is a function of the module that builds each element in a counted
loop (`array_from_f`). An integer-written `v` takes the element type of a declared type,
`const w: array<u32, 3> = new Array(3).fill(1)`.

Refused, each in both halves with `TS8099`, not supported yet, unless it says otherwise:

- `new Array(N)` with no `fill`, which JavaScript fills with holes: `"new Array(4)" makes an
  array of holes in JavaScript, and a hole is not supported yet. Fill it: new Array(4).fill(v).`
  `new Array()` and `new Array(a, b)` stay `TS8035`;
- a length that is no constant: `"new Float32Array(n)" takes its length from "n", which is no
  constant, and an array whose length is known only when the shader runs is not supported yet
  here. Write a constant length: an integer literal or a module constant.` A length of 0 is not
  supported yet either, and a negative or fractional length is `TS8003`, the `RangeError`
  JavaScript throws;
- an integer-written `v` that no declared type types, whose uses would decide its type (change
  0114, Amendment A3): `fill(f32(0))`, `fill(i32(0))` or `fill(u32(0))` says it;
- a `v` that is an object with a name, which every element would share: one object under two
  names is not supported yet (change 0142, stage 3), as for `new Array(N).fill(new P())`;
- a use of what `xs.fill(v)` gives back on an array that already exists, `const z = w.fill(2.)`:
  call it on its own line, then use `w`;
- `Array.from` with no function, with a function by its name, with a function that reads its
  first parameter (`undefined`) or takes a third, with anything but `{ length: N }`, and outside
  a function's body (at module scope or in a field's initializer);
- `new Float32Array()` with no length or another argument. `Int32Array`, `Uint32Array` and
  `Float64Array` stay unknown names (`TS8022`) until plan unit B2.

**A copy (change 0142).** An array is an object with the identity a JavaScript object has, so
`let ys = xs` names the same array (§70). `xs.slice()` with no argument gives a new array
instead, for numbers and vectors. `xs.slice()` of an array of objects is `TS8099`, not supported
yet (change 0142, stage 3): `"ps.slice()" gives a new array of the same objects, each one shared with "ps". Sharing the elements of two arrays is not supported yet (change 0142, stage 3). To copy each element, build the new array in a loop.` `structuredClone(xs)` gives a deep copy too (§10).

**The editor types all of it.** `interface Array<T>` in the ambient library declares the five,
as `lib.es5.d.ts` spells them with a `this` of `array<T, N>` and `index: i32`, and
`array<T, N>` picks them by name (Rule 3.6), so `scaled` above is an `array<f32, 4>` and
`glow`'s arrow function is checked against the element type.

## 66. `console`: what reaches the host

`changes/0014-gpu-console.md`, `changes/0019-console-table.md`. A shader function calls the
JavaScript console as TypeScript spells it, `console.log`, `console.info`, `console.debug`,
`console.warn`, `console.error` and `console.table`,
and the call reaches the host as an event, `{ method, args, span }`, handed to the sink the host
passes: `compile(src, { consoleSink })` for `eval`, `compileModule(m, { consoleSink })` and
`compileModuleJs(m, { consoleSink })`, or `startDebugSession(m, entry, args, { consoleSink })`
for a stepped run. The other methods of `console` are refused by name. The same places take
`externs`, the CPU implementation of each host symbol (§79).

```ts
"use typeshade";
declare const xs: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;

@compute([64])
export function scale(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= xs.length) {
    return;
  }
  const y = xs[gid.x] * 2.;
  if (y > 100.) {
    console.warn("large value at", gid.x, y);
  }
  out[gid.x] = y;
}
```

**An argument is a value, or a string literal, which is a label.** A value is anything with a
type the shader can hold: a scalar, a `bool`, a vector, a matrix, an `f64`, an array, a struct,
an enum member. A string has no GPU representation (§28), and a label never reaches one: it is
kept on the host, and the event carries it in the place it was written, so the call above
delivers `["large value at", 136, 272]`. A template with a value in it builds text at run time,
and is refused with the arguments to write instead (`console.log(\`x = ${x}\`)` is
`console.log("x =", x)`); so is any other string that is not a literal.

**`console.table` takes one value**, the data to show: an array, a struct, a vector, a matrix or
a scalar, anything `console.log` takes but text. The event carries it as `console.log`'s would,
except a matrix, which it carries as its columns (an array of column vectors, `m[j]` being column
`j`), so a table of a `mat4x4f` has four rows of four. The host prints it with its own
`console.table`. The host's second argument, the columns to show, is refused (`TS8099`) with the
remedy: select the fields in the shader, into a smaller struct, or filter the table on the host.

**A console call computes nothing a shader reads.** It is a statement, and its value cannot be
used. Its arguments are evaluated once, in order, as any call's are, so an argument that writes
(a method that changes its object, a helper that bumps a module variable) writes on every
target.

**Where it is delivered.** On the CPU (the oracle, the generated CPU code, `dispatch`, a debug
session), each call delivers its event to the sink when it runs, and to nothing when no sink is
passed. An event from an entry that takes `global_invocation_id`, or from a `dispatch`, carries its
`invocation`; a fragment entry's is the pixel, `[x, y, 0]`. The debugger steps through a call
and delivers its event at the step that runs it, the event `compile().eval` delivers for the same
entry and arguments; `startDebugSessionFromConfig` takes the sink as its third argument,
`{ consoleSink }`, beside the JSON configuration (changes/0018). By default WGSL
and GLSL ES 3.00 record nothing: the call is removed, and the writes of its arguments stay, so no
emitted byte depends on a console call.

Normal packed and Vite manifests separately retain a recorded variant for reachable, recordable
calls (§69). Its presence enables no logging. `device.load(manifest, { console: true })` selects it;
pack or Vite `console: 'never'` omits it. The ordinary WGSL and GLSL still record nothing.

**On WebGPU, when the compile asks.** `compile(src, { console: 'gpu' })` makes the WGSL record
each call a compute or fragment entry reaches. The compiler binds one storage buffer the author
did not write, `_console`, at group 0 past the module's own bindings (Rule 6.11), and
`result.console` says where, with the table of calls the decoder reads. The host does four
things:

```js
const log = result.console;
const buf = device.createBuffer({ size: 8 + 4 * 16384, usage: STORAGE | COPY_SRC | COPY_DST });
// bind `buf` at @group(log.group) @binding(log.binding), with the module's other resources;
device.queue.writeBuffer(buf, 0, new Uint32Array([0, 0])); // before each dispatch or draw
// after it: copy `buf` into a MAP_READ buffer, map it, and
const { events, dropped } = decodeConsole(new Uint32Array(mapped), log);
for (const e of events) sink(e);
```

The size is the host's: a call reserves its words with one `atomicAdd`, and one that does not fit
is dropped whole and counted in `dropped`. `decodeConsole` returns the events the CPU run
delivers, in the order the CPU runs a dispatch in (by invocation, `z`, then `y`, then `x`, and in
program order within one), each with its `invocation`. `reflect(m, { console: 'gpu' })` lists the
buffer beside the module's bindings, as it lists `_fp64`. `typeshade/emit-prod` never records.

**What is not recorded says so.** Under `console: 'gpu'`, `TS8071` is a warning on a call the
WGSL cannot record, and the call still reaches the sink on the CPU:

- a vertex entry reaches it: a vertex stage cannot write a storage buffer, and Tint refuses the
  module, so a function a vertex entry reaches records nothing on any stage. Log on the fragment
  side;
- an argument has no fixed size or is not a value: a runtime-sized array, a texture, a sampler;
- the stage already binds eight storage buffers, WebGPU's default limit.

A GLSL ES 3.00 program that `compile()` emits records nothing, with no diagnostic. Recording a
console on the WebGL2 tier is not supported yet (§69, Rule 11.11). A discarded fragment
writes nothing after its `discard`.

`examples/gallery/gpu-console/gpu-console.shade.ts` is the kernel above with a helper that warns and a `console.table`
of a matrix; the compile gate
hands Tint its WGSL both ways, as written and under `console: 'gpu'`. The `console-log` journey
runs its own kernel on WebGPU from the packed tarball, through `typeshade/runtime` (§69), and
holds the lines the runtime decodes equal to the CPU run's and to its host's own, line for line.

**How a line is printed.** The call layer (§64, §67) and the program runtime (§69) print each
event to the host's console with one prefix, whether the GPU recorded it or the CPU tier ran it:
the tier, the call's file and line, and the invocation when the event has one.

```
 GPU  particles.shade.ts:14  [3, 0, 0]  x 4.5
 CPU  particles.shade.ts:14  [3, 0, 0]  x 4.5
 CPU  terrain.shade.ts:6  height 0.25
```

- The tier is `GPU` for an event decoded from the console buffer and `CPU` for one the CPU tier
  ran. A browser draws it as a label with `%c`; Node skips the style, so a test runner prints the
  same text unstyled.
- The invocation is the event's own: `global_invocation_id` for a compute entry, the pixel
  `[x, y, 0]` for a fragment entry. A helper the host calls has none.
- The method stays, so a `console.warn` is a warning and the browser's filters still work.
- The prefix is the format string and the event's arguments follow it, so a label holding `%d`
  prints as written.
- A `console.table` prints the prefix on a `console.log` line, then the table.
- The warning for calls that did not fit the buffer carries the `GPU` prefix and names the entry.

The events keep their shape: a host that shows them itself passes a sink,
`createDevice({ console: sink })` (§69), and prints nothing.

**The editor** declares each method as the standard console does, taking any argument, except
`table`, which takes one, and reports what the compiler refuses among them in the compiler's
words. It completes the six methods after `console.` and no other.

---

## 64. Calling a module from host code

Nullable classes and nested optional fields also have no host value (§76, change 0098).
The same boundary refusal applies to null-only, undefined-only and three-state optionals.


An ordinary TypeScript file imports a `.shade.ts` and calls the helper functions it exports. The
call runs the module's own code **on the CPU tier, not on the GPU**, at `f32` precision, the way
the GPU would compute it (Rule 11.7). It is how host code shares a shader's math: a height query,
a picking test, a unit test. No device, buffer or compile step appears in the host's code, and
`typescript` is needed at build time only. A compute entry runs on the GPU through the same
import, and a full-screen fragment entry draws into a canvas (§67). The device a compute
entry runs on takes the limits and features that `configure({ limits, features })` names, and
`callDevice()` reports it (§65, change 0051). `configure()` is deprecated (change 0138, Amendment
A1): a device is opened by `createDevice({ limits, features })`.

A host call may reject with a `RangeError` or a `TypeError` when the program fails a checked operation: an unproved `a as B` whose value is not a `B` rejects with a `TypeError` (the CPU tier names the class: `a value of class X is not a B`; a GPU tier names the operation and the site), and a stack overflow (proposal 0163) with `RangeError`. The message names the source file and the line. The runtime reads one error word after the call and before the result resolves, and at the end of a `fuse` scope. The values that a failed call wrote are unspecified, and the host does not read them. The CPU tier throws the same errors at the failing operation (Rules 8.21, 11.7, 11.8 and 11.13, change 0161).

A trailing parameter that has a constant default is optional in the host call, as it is in TypeScript: `scale(x: f32, k: f32 = 2)` is declared `scale(x: f32, k?: f32)`, and `scale(3)` and `scale(3, undefined)` use `2`. A parameter whose default reads a binding, an `override` or a module variable, or calls a function, stays required, and the declaration's doc comment says so (change 0164, Rule 8.21).

```ts
"use typeshade";

export const EPS: f32 = 0.001;

/** The height of the terrain at `p`, from the four wave constants `k`. */
export function height(p: vec2, k: vec4): f32 {
  return k.x * sin(p.x * k.y) + k.z * cos(p.y * k.w);
}

export function normal(p: vec2, k: vec4): vec3 {
  const dx = height(p + vec2(EPS, 0.), k) - height(p - vec2(EPS, 0.), k);
  const dy = height(p + vec2(0., EPS), k) - height(p - vec2(0., EPS), k);
  return normalize(vec3(-dx, 2. * EPS, -dy));
}

@fragment
export function fs(p: builtin<"position">): vec4 {
  return vec4(normal(p.xy * 0.01, vec4(1., 0.5, 2., 0.25)) * 0.5 + 0.5, 1.);
}
```

A parameter written as an object type literal is a host value of the same form as an alias of it:
`function area(s: { width: f32; height: f32 }): f32` takes `{ width: 2, height: 3 }` from the host
(change 0165).

That module is `terrain.shade.ts`. A host file calls it like any other module:

```ts
import { height, normal } from './terrain.shade.ts';

const k = [1, 0.5, 2, 0.25] as const;
const h = height([0.5, 0.5], k); // an f32: a number
const n = normal([0.5, 0.5], k); // a vec3: a readonly tuple of three numbers
```

**The setup.** With the published or built packages installed (`npm install -D typeshade @typeshade/cli`), run `npx typeshade init` in an existing Vite project (change 0085).
It adds `typeshade` and `@typeshade/cli` to `devDependencies`, each where it is missing (change 0204).
The command creates or merges the plugin configuration, host-view settings, shader project and synchronization scripts.
It prints each changed file. Unrelated settings, script commands and JSONC comments are retained.
A repeated successful invocation changes no file. Conflicts are refused before the first write.

**The section for coding agents** (change 0205). The command also writes a short section in
`AGENTS.md` of the project directory. The section tells an agent how to check a shader, where the
guide is, how to repair the setup and which files are generated. It stands between the lines
`<!-- typeshade:begin … -->` and `<!-- typeshade:end -->`.

- The first set-up, which is the run that creates `tsconfig.shade.json`, creates the file or adds the
  section at its end.
- A later run renews a section that is there, and does not add one.
- `npx typeshade init --agents` adds the section to a project that is already set up.
- `--no-agents` leaves `AGENTS.md` as it is. The command refuses the two options together.
- The command keeps each byte outside the markers, line endings and a byte order mark included.
- A marker inside a Markdown code fence is text, not a marker. The command adds no section to a file
  that ends inside a fence, and prints a line that says so.
- These are conflicts, and the command then writes no file: one marker without the other, markers in
  the wrong order, two sections, and a text that holds U+FFFD or NUL.
- The command never writes through a link: a symbolic link to any target, or the one-line file that
  Git checks out in its place. Where the run would change the text, it prints a line that names
  `AGENTS.md`, and the rest of the set-up goes on. It never edits a `CLAUDE.md`.
- It looks for `CLAUDE.md`, `.claude/CLAUDE.md` and `CLAUDE.local.md` in the project directory and
  above, up to the directory that holds `.git`, and never in the root of the file system above the
  project. `~/.claude/CLAUDE.md` does not count. If one of these files exists and none imports the
  project's `AGENTS.md`, it prints one line that names a file and the import to add. A `CLAUDE.md`
  that is a link to `AGENTS.md` imports it. An import in a code span, a code fence or a block HTML
  comment does not count.

A GitHub source archive instead points the CLI and exports at TypeScript inside `node_modules`.
Node refuses that installation with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`.
Run its CLI with `bun node_modules/typeshade/src/cli/bin.ts init`, or replace `init` with `check src` or `sync src`.
Bun starts the compiler on the TypeScript wasm build, so first install `@typescript/typescript-wasip1-wasm` at the version of `typescript` ([README](../README.md#getting-started)).
The archive also lacks the generated `dist/shade.d.ts` that `typeshade/shade` names.
Initialization supplies neither a compiler build nor that declaration, and its generated scripts do not change the runtime.
Until `@typeshade/cli` is on npm, remove it from `devDependencies` after `init`, or the next install fails, and run each generated script through `bun node_modules/typeshade/src/cli/bin.ts`.
Use a tarball with compiled JavaScript entry points and generated declarations for the Node/Vite setup below.
Building `dist/` alone does not redirect the source package's manifest.
For a source installation, check shaders through Bun's CLI; ordinary `tsc` cannot resolve its missing ambient declaration.

The initializer accepts an ESM Vite configuration with a static default object or `defineConfig({ ... })` and a literal plugin array.
CommonJS configurations retain manual setup. A new configuration uses an ESM file extension when the package is not a module.
It retains existing TypeShade options and other plugins. An unrecognized dynamic configuration uses the manual setup below.
It selects the standard app project among Vite's project references. Use `--project` to select another host config when necessary.
The selected host project must support `noEmit: true` and `allowImportingTsExtensions: true`.
Conflicting explicit or inherited values must be resolved before initialization.

Install scripts synchronize host views. Typecheck and build scripts synchronize them, then run `typeshade check`, before their original commands.
Generated hooks use `--allow-empty`, so a project works before its first shader exists.
Without that explicit flag, `typeshade check` and `typeshade sync` still refuse a tree with no shader file.
The shader project supplies ambient types. Validation uses the compiler and language service through `typeshade check`;
it does not claim that ordinary `tsc` accepts a shader file whole: its entry forms are plain TypeScript (change 0111), but its vector arithmetic is an operator TypeScript does not overload.
Importing the runtime or loading the Vite plugin does not initialize configuration files.

The packed journey `journeys/_project-init/` initializes a clean project and verifies install, typecheck, build and a WebGPU call.
The manual setup remains supported below. The import journey (`journeys/_host-import/`, run by
`bun run gate:journeys`) checks the manual configuration against the packed tarball:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { typeshade } from 'typeshade/vite';

export default defineConfig({ plugins: [typeshade()] });
```

Fusion origins use source file names by default. To make those identities independent of the
checkout directory, opt in with `typeshade({ originNamespace: '@acme/effects' })` (change 0122).
Use a distinct nonempty namespace for each independently built package that can share a fusion scope.
The plugin combines that exact namespace with each module's path relative to Vite's root as a JSON tuple.
Nested paths and `../` remain part of the identity. External modules need a stable relative workspace layout.
The root and shader path must be absolute and on the same drive or UNC share; invalid configuration throws a plugin error.
Direct hook callers must supply `root` to `configResolved` when using this option. Calls without the option retain their existing behavior.
This makes fusion identities portable; source spans and other metadata can still contain absolute paths (§71).

```jsonc
// tsconfig.json, the host project's own: two lines
"moduleSuffixes": [".typeshade", ""],
"exclude": ["src/**/*.shade.ts"]
```

```jsonc
// package.json
"scripts": { "prepare": "typeshade sync" }
```

```
# .gitignore
*.shade.typeshade.ts
```

**The plugin's options.** The first is when the console is recorded (§66, §67), `typeshade({ console })`:

- `'dev'`, the default, records in `vite dev` and not in `vite build`, so `typeshade()` is
  `typeshade({ console: 'dev' })`.
- `'always'` records in both, for a problem that shows only in a deployed build. Each dispatch
  and draw of an entry that logs then binds one storage buffer, adds one atomic per call and reads
  the buffer back after the work; the plugin says so in one line when the build starts.
- `'never'` records in neither, so `vite dev`'s WGSL is the production WGSL byte for byte.

Normal production manifests retain `variants.console` only when an entry reaches recordable calls.
This adds no recording or printing to ordinary calls. A program-runtime host can select it with
`device.load(manifest, { console: true })` without an emitter or IR (§69).
`'never'` also omits this optional variant to reduce generated size.

A value that is none of the three is a `TypeError` when the config loads. `typeshade({ ir: true })`
also puts each module's portable IR in its manifest, the default export, for the load-time
emitter (§69); it is off by default, since it is about three times the WGSL gzipped.

Fusion facts for eligible kernels (§65, §71) are included by default in both `vite dev` and `vite build`.
`fuse: false` omits those facts to reduce generated size; `fuse: true` keeps the default.
This option is independent of manifest `ir` and ordinary-call private input projection.

**`tiers`** (change 0195). A page that opens only GPU tiers leaves out the CPU tier of its
build: `typeshade({ tiers: ['webgpu', 'webgl2'] })`. The default keeps every tier. The list
starts with `'webgpu'` and `'webgl2'`, and may add `'cpu'` and then `'wasm'` after them; no
option leaves a GPU tier out (OD-11, OD-15). The plugin throws at the start of the build for any
other list, and names the missing tier. A list without `'cpu'` has these effects in `vite build`:

- The generated module holds the host form of each function, which every tier needs: a helper,
  a constant, a class member, a parameter default and the range, tail and stores of a kernel.
  It holds no CPU-tier form: the body of each kernel and each entry is left out.
- The CPU tier's code (`rhi/cpu`, the libm and the builtin tables) stays out of the bundle, in a
  bundler that splits and in one that does not.
- `createDevice({ prefer })` skips `'cpu'` with the reason "not in this build"
  (`SkippedTier`), and a call with no device and no GPU throws the same refusal.
- A call that only the CPU tier can run fails the build, and the message names the call. A
  kernel is only a CPU kernel when it has neither a WebGPU nor a WebGL2 form (§65).
- `vite dev` keeps every tier: Vite pre-bundles the runtime there, so no stub applies.

`prefer` stays a run-time list, so a host that lists tiers keeps `tiers` and `prefer` in step.

A module that emulates `f64` (§39) carries its WGSL twice in the generated module, once under
each flavor of the emulated double, and each kernel function that lowers (§65) carries its own
twice. The owner of a call picks the flavor at run time (§65). A module that emulates none
carries one text, as before.

**The host view.** A host program cannot type-check the shader source: its vector arithmetic
is an operator TypeScript does not overload, a stage attribute on an entry is
TS1206, its vocabulary meets the DOM's (`length`, `location`), and a host array is not a branded
`vec2`. So the host reads a generated file instead. The plugin writes a _host view_ beside each
module, `terrain.shade.typeshade.ts`, and `moduleSuffixes` makes `tsc`, the editor, typescript-eslint
and `vitest --typecheck` resolve `./terrain.shade.ts` to it. Vite ignores `moduleSuffixes`, so the
bundle reads the source, through the plugin:

```ts
// Generated by typeshade from terrain.shade.ts. Do not edit; `typeshade sync` rewrites it.

import type { f32, vec2, vec3, vec4 } from "typeshade/runtime/internal";
export declare const EPS: f32;
/** The height of the terrain at `p`, from the four wave constants `k`. */
export declare function height(p: vec2, k: vec4): f32;
export declare function normal(p: vec2, k: vec4): vec3;
/** Draws one frame into target. The first draw into a canvas decides its tier: WebGPU, then WebGL2, then the CPU. The promise resolves when the frame is submitted; nothing is read back. */
export declare function fs(target: HTMLCanvasElement | OffscreenCanvas, bindings: {}): Promise<void>;
```

**The names in the view** (change 0116). The view spells each type with the name the shader
writes: `f32`, `vec3`, `mat4x4`, `array<f32>`. `typeshade/runtime` exports each name as a type,
one for each value type of the shader's vocabulary, and the view imports the names it writes
from the runtime it imports `Pack` from. A host file imports them the same way:

```ts
import type { f32, vec2, vec4 } from 'typeshade/runtime';
import { height } from './terrain.shade.ts';

const k: vec4 = [1, 0.5, 2, 0.25];
const h: f32 = height([0.5, 0.5], k);
```

Each name is a name for a host value of the table below, and the values do not change. A scalar
is the `number` or `boolean` it is, with its name as an optional phantom property, so a plain
literal is an `f32` and an `f32` is a `number`. A vector is a `readonly` tuple of its scalar. A
matrix is a `readonly` tuple of its components, column-major, with its name as a scalar has its
name, so an array of `mat2x2` is an array of matrices and not the typed array an array of `vec4`
is. `array<T, N>` is a `readonly T[]`. `array<T>`, an array with no size, is what a kernel
function and an entry's binding take: the typed array of the scalar of `T`, or an array of
structs, and for a scalar or a vector `T` a `Buffer` of it (§65; change 0138, Amendment A10, Q-I). Two names are two types: an `f32` is not a `u32`, and a
`vec3` is not a `vec2`. A result is `readonly`, as an argument is (decision D1), so copy a result
before you write into it.

A host vector is a `readonly` tuple, so `frame.size[0] = w` is a type error and `frame.size.x` does not exist.
To change one component, pass a new tuple: a host builds the whole value each frame, `fs(canvas, { frame: { time, size: [w, h] } })`.
`examples/hosts/host-draw/host.ts` is that pattern.

A struct goes by its name, as an argument and as a result (decision D7). An `interface` or a
`type` is the object of its fields. An exported class is the class, so a host passes an instance
it built with `new`; the call still takes a plain object of the fields (Rule 8.21), a struct with
a private field apart (below), and `tsc` refuses one where the class has a method or an accessor
the object lacks, since TypeScript compares types by their shape. A struct the view declares no name for is its fields, and so is
a constant of a struct, which is a frozen object of its fields. In a binding and in an array with
no size, a struct that holds a key or a `Record` is its fields too, since they hold a key as its
id. An enum, a key type and a `Record` keep their spelling.

A host program that holds each value in the shape the old spelling gave it keeps type-checking
(decision D10), with these exceptions, each a type error at the host's line that one annotation
fixes: a program that writes into a result in place copies it first; a value of one name where
another goes, an `f32` held as a `u32`, is refused; a matrix held in a type of unknown length
(`number[]`) takes the family's name; a result held in a mutable tuple type takes the family's
name; and a plain object where an exported class's instance goes is built with `new`.

**The author's comments** (change 0108). The view carries the JSDoc the author wrote. Each block
(`/** … */`) above an exported declaration is copied into the view, as written and in source order,
above the export. This holds for a function, a constant, a class, an `interface` or a `type` and each
of its fields, an `enum` and each of its members, a `@compute` entry, a kernel function, a
full-screen `@fragment` entry and an export that is `never`. What the module re-exports from a
shader file it imports (§68) carries the comment of the file that declares it. A `//` comment, a
`/* */` comment and a comment inside a body are not copied. The tags are copied and are not checked.

The view documents an export as a library does: with the author's words and nothing else. An export
with no JSDoc has no comment. The view writes a sentence of its own only where the export behaves
unlike the default, and the sentence says what an author must know and the types do not show. It is
plain words and names no rule, change, issue or diagnostic code. It stands after the author's
summary and before the first block tag (`@param`, `@returns`, `@remarks`), after one empty comment
line, so a hover shows it with the summary and not under a tag. When the author has no block tag, it
follows the whole text. An export with no JSDoc and such a sentence has the sentence alone. The
continuation lines of an author's block are written with ` * `, and the indent that the author gave
them under the first line is dropped. A class stands over several lines, so the comment of a field
is on the line of the field. So is the comment of each member the view declares: the constructor, a
method, each half of an accessor and a static method. A member declared `never` (Rule 8.20) has the
author's blocks and, after the summary, the sentence of the view, as an export has. An `interface`,
a `type` and an `enum` stand on one line, and over several lines when one of their fields or members
has a comment. A field that an `interface`, or a class whose base is not exported as a class, takes
from its base carries the comment of the base's field, as TypeScript's hover shows it.

The comment of a class member follows four more rules. A member that a class takes from an exported
base class stands in the base, with its comment. A class that the view declares without `extends`
carries the comment of each member it takes from its base. An overload signature with no body is not
copied, because the view is written from the implementation. A static field is a constant of the
module (§26) and not a member of the host class, so its comment has no line in the view.

A kernel function and a `@compute` entry have three signatures (Rule 11.8, §65, §67; change 0138,
Amendments A10 and A11): a call with plain data, which returns a promise; a call on a resource, which
takes a `Buffer` or a `Uniform`, an exported binding among them, and returns nothing, or for a kernel
function's result its `Buffer`s; and a call on a resource that writes a plain array, which returns a
promise of plain data. The signatures show these forms, and the comment does not repeat them.

The view writes a sentence for these exports and no others (change 0184):

- A kernel function that runs on the CPU only: `It runs on the CPU only: <reason>.`, or
  `It runs on the CPU only.` when the compiler has no reason to give. For a loop the sentence is
  `It runs on the CPU only, because a loop in it cannot run on the GPU; the compiler reports which loop and why.`
  The thrown message and the fuse reason of the same case keep their own text
  (`a loop of it runs on the CPU (TS8070)`).
- A kernel function with a loop whose trip count comes from an array: the loop runs from a count
  that the GPU computes, and a write past the end of an array is dropped.
- A kernel function that pushes onto an array: the array may be passed as
  `{ array, length, offset? }`, and the pushes start at the length that the `Buffer<u32>` holds at
  `offset`.
- A kernel function whose result no `Buffer` holds: a call on a resource that does not wait is
  refused.
- A kernel function that makes the array it returns: the caller owns the array, a call on a resource
  returns a new `Buffer` that the caller disposes, and a length of 0 throws a `RangeError`.
- A `@compute` entry: its workgroup size, and that the `offset` of `{ indirect, offset? }` counts
  elements, not bytes. When an `override` sets a size, the sentence says `by default` after the
  size, since the host's `constants` can set the size of the entry.
- A resource whose length the shader does not give: `at` and `read` throw a `TypeError` until the
  host calls `resize(n)` or `set(data)`.
- A full-screen `@fragment` entry, another resource that a module exports, a type with no host
  value, an export that is `never` and the compiled program.

The plugin rewrites a view when its module changes, in `vite dev` and in `vite build`. On a clean
checkout `tsc` often runs before Vite (create-vite's `build` script is `tsc && vite build`), so
`typeshade sync` writes every view first; `typeshade sync --check` fails on one that is missing or
stale. A module that uses a function or a global the host supplies (§79) builds, and
`typeshade/runtime` does not run it yet: `typeshade sync` writes the view, prints a note for each
symbol and exits 0, with and without `--check`. A change to a comment alone makes the view stale. The views are generated files, and
git-ignored. When a view is missing or stale and a symbolic link stands at its path, no view is
written. The plugin fails the build and `typeshade sync` exits 1, each with an error that names the
link. The file that the link names keeps its text.

**The default export is the program.** A module's host import has one more export than the module
writes: its default export is the compiled program's manifest (§69), which the view types as
`Pack<{ vs: …; fs: … }>`: for each entry, the bindings it reaches, each with the values a draw or
a dispatch may pass for it (change 0030). A binding of a struct type is the struct's name, where
the view declares one, beside the packed forms the runtime takes (change 0116, decision D8). The
module's own default export, if it writes one, has
no host face, as it never had. A bundle that imports the default export alone carries the
manifest and none of the CPU tier.

```ts
import program from './terrain.shade.ts'; // the manifest: WGSL, bindings, entries (§69)
import { height } from './terrain.shade.ts'; // a helper, on the CPU tier
```

**What a host can call** (Rule 8.20): an exported function that is not an entry point, is not
generic, takes no function, has a host value for each parameter and for its result, and reaches
no binding, no workgroup variable and no builtin that a host call does not run yet (Rule 11.7). An exported constant, an
`enum` and a class are values too (change 0109): a class is built with `new`, and its
constructor, methods, accessors and static functions run on the CPU tier, each admitted by the
same conditions as a function (below). An exported `interface` or `type` is a type, as is a struct
another file declares where an export's signature names it, and a class with a field that has no
host value; what the module re-exports from a shader file it imports (§68) is one of its exports.
A compute entry is called, and a
full-screen fragment entry drawn, as §67 says, and a kernel function called as §65 says. Every other export is in the view as `never`, with the reason in a comment, so calling one
is a type error at the host's own line.

| Export                                       | In the host view                                             |
| -------------------------------------------- | ------------------------------------------------------------ |
| a function a host can call                   | `export declare function f(…): …`                            |
| a constant                                   | `export declare const K: …`, a frozen copy                   |
| an `enum`                                    | its members as values, and a type of their numbers           |
| a `class` (§26)                              | `export declare class C { constructor(…); … }`, a value      |
| an `interface` or a `type`; a `class` with a field that has no host value | `export interface S { … }`      |
| a compute entry                              | `export declare function e(bindings, workgroups): Promise<void>` (§67) |
| a full-screen fragment entry                 | `export declare function e(target, bindings?): Promise<void>` when no host binding is reached; otherwise `bindings` is required (Rule 8.24; §67) |
| a kernel function (§65)                      | `export declare function k(…): Promise<R>`                   |
| a kernel function that makes its result (§65) | `export declare function k(…): Promise<Float32Array>` for `f32[]` and a vector of `f32` (`vec4f[]`, its components one after another), `Promise<Int32Array>` for `i32[]` and `vec2i[]`, `Promise<Uint32Array>` for `u32[]` and `vec2u[]`, `Promise<T[]>` for a struct `T`, whose unwritten elements of a fill, and pushes of one object, share one object as in JavaScript (Amendment A8, item 4); no argument for the array it makes; for one it grows with `push`, the elements pushed (S5d) |
| a vertex entry, a generic function, a binding, anything else | `never`, with the reason and the work that adds it |

**Host values** (Rule 8.21) are the representation the CPU tier already runs on:

| TypeShade type                            | spelled in the view as                              | argument                                                   | result         |
| ----------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------- | -------------- |
| `f32`, `f64`                              | `f32`, `f64`                                        | `number` (an `f32` is rounded as a buffer write rounds it) | `number`       |
| `i32`, `u32`                              | `i32`, `u32`                                        | `number`, an integer in the type's range                   | `number`       |
| `bool`                                    | `bool`                                              | `boolean`                                                  | `boolean`      |
| `vecN` and its `f`, `i`, `u`, `f64` forms | `vec3`, `vec3i`, `vec3u`, `vec3f64`                 | `readonly [number, …]` of N                                | the same       |
| `vecNb`                                   | `vec3b`                                             | `readonly [boolean, …]` of N                               | the same       |
| `matCxR`                                  | `mat2x3`, `mat4x4`; `mat4x4<f64>` for a `mat4<f64>` | `readonly [number, …]` of C×R, column-major                | the same       |
| `array<T, N>`                             | `array<T, N>`                                       | `readonly T[]` of N                                        | the same       |
| a struct                                  | its name, the class for an exported class; its fields where the view declares no name | an object of its fields, an instance of its class included | an instance of its class where the class is exported and not abstract, else an object of its fields |
| an `enum`                                 | `i32`                                               | the member's number                                        | the same       |
| a key type (§75)                          | the union of its members                            | one of its members, a string                               | the same       |
| a `Record` over a key type (§75)          | an object of its members                            | an object with one property for each member                | the same       |

Each argument is checked and converted at the call, for the caller `tsc` did not read: an
`ArrayLike` of the right length, a `Float32Array` included, becomes a fresh array, and a value
that does not fit is a `TypeError` naming the function, the parameter and its type
(`height(): parameter "p" (vec2): got an array of length 1.`). The result aliases no argument.
The call is synchronous, and no later tier makes it otherwise. As a helper's parameter, a
runtime-sized array, an atomic, a texture, a sampler and a binding have no host value: a
runtime-sized array parameter belongs to roadmap item 15, and a binding is what an entry takes
(§67). An optional value, `T | undefined` (§76), has no host value yet either, as a parameter
or as a result, and neither has a struct with an optional field, an array of optionals or an
optional parameter `x?: T` (change 0093, decision D7): the host view declares such an export
`never`. Its comment gives the sentence
`Not callable from host code: parameter "v": an optional value, f32 | undefined, has no host value yet.`
(or `its result: …`), which names the field through a struct, `its result: field R.w: an optional
value, f32 | undefined, has no host value yet`. The `reason` of the face and the thrown message
add `(Rule 8.21)` to those words. A host mapping
such as `number | undefined` waits for a later proposal (change 0088, decision D4).

**A class** (change 0109). An exported class is a value of the host face. A shader module
declares a filter as a class, and a kernel function runs a bank of them:

```ts
"use typeshade";

/** A one-pole lowpass with its state. */
export class OnePole {
  z: f32 = 0.;
  k: f32;
  constructor(k: f32) {
    this.k = k;
  }
  /** One sample through the filter. */
  tick(x: f32): f32 {
    this.z = this.z + this.k * (x - this.z);
    return this.z;
  }
}

/** Runs every filter of the bank over its block, one lane per filter. */
export function run(out: array<f32>, xs: array<f32>, filters: array<OnePole>, block: u32) {
  for (let i: u32 = 0; i < filters.length; i++) {
    for (let n: u32 = 0; n < block; n++) {
      out[i * block + n] = filters[i].tick(xs[i * block + n]);
    }
  }
}
```

That module is `filters.shade.ts`. A host file builds the bank with the class's own constructor,
tests one filter on the CPU tier, and hands the instances to the kernel as the structs they are:

```ts
import { OnePole, run } from './filters.shade.ts';

const filters = Array.from({ length: 64 }, () => new OnePole(0.1)); // the constructor, on the CPU tier
filters[0].tick(1); // the method, on the CPU tier, with the same math the kernel runs
await run(out, xs, filters, 1024); // the instances, taken as the structs they are
```

The view declares the class with the host type of each member, and carries the comment of the
class and of each member (change 0108). A kernel function's array is `array<T>`, and an array of
the class's instances is `array<OnePole>` (decision D7):

```ts
/** A one-pole lowpass with its state. */
export declare class OnePole {
  constructor(k: f32);
  z: f32;
  k: f32;
  /** One sample through the filter. */
  tick(x: f32): f32;
}
/** Runs every filter of the bank over its block, one lane per filter. … */
export declare function run(out: array<f32>, xs: array<f32>, filters: array<OnePole>, block: u32): Promise<void>;
```

`new OnePole(0.1)` checks and converts its arguments as a helper call does, runs the class's
constructor on the CPU tier, field initializers included, and returns an instance whose own
enumerable properties are the fields, each a host value. A class with no constructor builds its
fields from their initializers, and a field with neither takes the zero value of its type, as
`new` gives it in the module (§26). A method converts its arguments, runs with the instance as
its object and returns a host value; a method that changes its object writes the instance's
fields back in place. A static function is a static method of the class, a getter and a setter
are an accessor property, and a field that holds a function is a method under the field's name.
Each member is admitted by the conditions of a function a host can call: one that fails one is
declared `never` in the class, with the reason in its comment, so a call of it is a type error at
the host's line, and the class is still a value. An `abstract` class is declared `abstract`, and
`new` of it is refused. A class that extends another is declared with its `extends` where the
class above it is exported as a class too, and its class extends that class in the generated
module, so `instanceof` holds along the chain; each class runs the functions the module lowers
for it, so a call on an instance dispatches as it does in TypeScript. Where a member a host can
call stands where the class above declares it `never` (or the other way round between an accessor
and a `never` member), TypeScript refuses the override, so the view declares that class whole,
without `extends`; its JavaScript class extends all the same.

An instance is taken wherever a struct's object is: as a parameter, a field, an element of an
`array<T, N>`, an element of a kernel function's array or a binding of an entry. The check reads
the fields the struct declares and ignores the prototype, and a plain object of the fields is
taken as before at run time, a struct with a private field apart (below); the view writes the
class's name there (change 0116, decision D7), so `tsc` asks for an instance. A struct a result holds is an instance of its class where the class is exported
and not abstract, built without running its constructor, so `tick()` works on what a helper
returned. A generic
class stays `never`. A class with a field that has no host value (an atomic, a texture, an
optional value) stays a type, `export interface`, with the reason on its line. Nothing a class
does on the host runs on the GPU: the GPU runs a method through a kernel function or an entry that
calls it on an element of an array (§65, §67). A host method converts at the boundary at each
call, as a helper does, so a host loop that ticks an instance once per sample pays that per
sample: the host method is the reference, and the kernel is the fast path.

**A private name** (change 0109, Amendment 2). A field written `#n` is declared as itself in the
view, with its comment, and a host cannot name it. A public accessor or method of the name `n`
stands beside it, as in §26, and `tsc` takes the two:

```ts
"use typeshade";

export class Counter {
  /** The count so far. */
  #n: u32 = 0;
  /** The count, read through the accessor. */
  get n(): u32 {
    return this.#n;
  }
  /** Counts once. */
  tick(): u32 {
    this.#n = this.#n + 1;
    return this.#n;
  }
}
```

```ts
export declare class Counter {
  constructor();
  /** The count so far. */
  #n: u32;
  /** The count, read through the accessor. */
  get n(): u32;
  /** Counts once. */
  tick(): u32;
}
```

An instance holds the field as its own property under the string key `"#n"`, so `c.n` reaches the
accessor on the prototype, as it does in the shader, and `Object.keys(c)` lists `"#n"`. The host
value of a struct with that field carries the key wherever one is taken or given: a parameter, a
result, a constant, an element of a kernel function's array, a binding of an entry and an element
of a `Resident`. A plain object of the fields has no such key. The call refuses it with a
`TypeError` that names the key and says to build the value with `new`, and `tsc` refuses it too,
since the private name gives the class a brand. A private method and a private static are not in
the view. TypeScript reads `#n` in a view for a `target` of ES2015 or later (TS18028 otherwise).

**Resources** (change 0138, milestone 1; Rule 8.21). A class a shader module exports also types
data a host keeps for the GPU. `uniform(Camera, { … })` makes one struct laid out as a
`uniform<Camera>` binding is, a `Uniform<Camera>`; `zeros(Particle, n)` and `array(Particle, data)` make `n`
structs laid out as a `storage<array<Particle>>` binding is, a `Buffer<Particle>`.

```ts
import { uniform, zeros, array } from 'typeshade/runtime';
import { Camera, Particle } from './scene.shade.ts';

const camera = uniform(Camera, { time: 0 });
camera.pos.set(0, 2, 5); // a vector, from its components
camera.view.set(view); // a matrix, from an array of 16, column-major
camera.set({ time: now / 1000 }); // some of the fields
const pos = camera.pos.get(); // Readonly<Float32Array>: the field's view

const ps = zeros(Particle, 1024);
ps.at(3).vel.set(0, 1, 0);
const seeded = array(Particle, [{ life: 1 }, { life: 2 }]); // the other fields are zero
const all = await ps.read(); // Particle[], each an instance of the class
ps.resize(2048); // the first 1024 keep their values, the others are zero
ps.set([{ life: 1 }]); // the length of the data, and its values
```

Each uniform and storage array is a byte range of one memory region (R17 of change 0138), an
`ArrayBuffer` that is resizable where the runtime has one. Each field has one accessor with a
typed view of the region, made once and made again only after the region moved its ranges. `set`
checks each number as a call checks it (Rule 8.21), compares it with what the view holds, writes
only a changed one and marks its bytes dirty; it allocates nothing. A uniform widens its one dirty
byte range. A buffer keeps a dirty range for each element written, and joins two ranges that
touch, so `ps.at(2)` and `ps.at(3)` are one range and `ps.at(9)` another. When a buffer holds more
than 16 ranges, it joins them into one, from the first dirty byte to the last: each range is one
upload call, and past 16 calls fewer, larger uploads cost less (change 0138, Amendment A5, D2).
`get` returns a scalar's number, or the typed view of a vector, a matrix or an array of scalars,
each element at its stride (a matrix column of three rows has a fourth, unused lane). An `f64`
field is two `f32` halves in the region, so its `get` returns the joined number or a new
`Float64Array`. A host that writes through a view sets `needsUpdate = true`, which marks the whole
resource dirty. A new resource is dirty over its whole range.

A buffer's length is the host's to set (change 0138, Amendment A3). `ps.resize(n)` gives it `n`
elements: the ones that fit keep their values, and a new one is zero. `ps.set(data)` gives it the
length of `data` and its values, as `array(Particle, data)` reads them: a field that an element
does not name is zero. A `data` with a value that does not fit throws and changes nothing. Each
of the two gives the buffer another range of the region and marks its whole range dirty. An
accessor that `at` returned before reads the new range. An accessor of an element that is gone
throws a `TypeError`: `ps[1].life: ps was resized, and this element is no longer in it. Take the
accessor again with at().`

A resource is freed by `dispose()` or when the garbage collector reclaims it. Where the runtime
has `Symbol.dispose`, a resource has `[Symbol.dispose]()` as well, which `using` calls at the end
of a block: `using ps = zeros(Particle, 64);`. The types of `Uniform` and `Buffer` declare it where
the host's `lib` declares `Symbol.dispose` (change 0138, Amendment A5, D4). An accessor of a freed resource throws a `TypeError` that names it:
`Uniform<Camera> was disposed; its fields cannot be read or set. Make a new one with
uniform(Camera).` A class with a field that has no layout (a `bool`, a two-row matrix in a
uniform) is refused with the reason, and so is a field named like the accessor's own member
(`set`, and on a uniform `needsUpdate` and `dispose`): the runtime throws a `TypeError`, and the
host's editor reports TypeScript's `TS2345` on the call, `uniform(Loose)` (`TS2769` on
`array(Loose, data)`), whose text names `TS8079` and the field, from the types of `uniform`,
`zeros` and `array` (Amendment A5, D3; Amendment A6). `texture({ size, format })` returns a `Texture`, the type
`typeshade/runtime` exports for a device's texture (D5). A texture lives on its device
only and takes no range of the region.

**A call on a resource** (change 0138, R2; Rules 8.21 and 11.8). A kernel function that returns
nothing (§65) and a `@compute` entry (§67) take a `Buffer` where they take an array with no size of
its class, and a `Uniform` where they take its struct, an exported binding among them. Such a call
does not block and returns nothing. The host awaits only `read()`:

```ts
import { uniform, zeros } from 'typeshade/runtime';
import { Particle, Params, age, move } from './scene.shade.ts';

const ps = zeros(Particle, 1024);
const p = uniform(Params, { dt: 1 / 60, drag: 0 });
age(ps, 1 / 60); // returns nothing: the call is recorded
move(ps, p); // sees p as it is now
p.dt.set(0); // a later call sees this; move() does not
const out = await ps.read(); // submits, waits, and lands the values in the region
```

The call checks every argument at once. The runtime submits the recorded calls in the order they
were made: when the current microtask checkpoint ends (change 0138, Amendment A5, Q4), at a
`read()`, or before a call or a draw with plain data only. JavaScript cannot see the end of a
checkpoint, so this version submits in the next task (deviation D-f of change 0138, open). Each
call sees the values of its own call. The call copies the dirty ranges of a `Buffer` and the value
of a `Uniform`. The submission writes each range to the device, one `writeBuffer` for each dirty
range on WebGPU. The first call that takes a `Buffer`, and the first after `set(data)` or
`resize()`, copy the whole array, which uploads whole. `read()` lands what the calls wrote in the
buffer's range of the region.

The window of a `Buffer` is the time from a call that writes it to its `read()`. In the window the
buffer's values are on the device. `set` of the buffer then throws a `TypeError`, as `get` does
(the owner's decision of 2026-11-11): `` Buffer<Particle>[0].life.get(): a call wrote
Buffer<Particle>, and its values are on the device until `await Buffer<Particle>.read()` brings
them back; await it first. `` A `set` there would write the element's other fields back over what
the call wrote. `set(data)`, `resize` and `needsUpdate` throw too, since each would drop or
overwrite what the call wrote. The owner accepted these three with the merge of the slice that
added them (change 0138, Amendment A7).

Beside the checks of a call with plain data, a call on a resource refuses these, with a `TypeError`
at the call, and then changes no `Buffer`:

- a result no `Buffer` holds (a matrix of `f64`, an `array<S, N>` whose `S` holds a `Record` or a
  matrix of `f64`, and a struct that holds one): `` f(): takes a resource, and returns
  mat2x2<f64>, which has no host value. A call on a resource gives a Buffer for a number, a vector,
  a bool, a key, a matrix of f32, an array<T, N> of them or of structs, and a struct or a Record of
  those (change 0138, Amendments A10 Q-C, A11 Q6 and A12, decision 4); pass plain data and await
  the call. `` An `array<Record<K, T>, N>` and a nested sized array are refused in the source
  already, with `TS8099`.
- a `Map`, a `Set` or a sized binding the call writes that is no `Buffer`: `living(): parameter
  "seen" is written by the call, which takes a resource, so it does not block and nothing waits to
  read it back: pass a Buffer, or array(xs), and await its read() (change 0138, R2).`
- a `Buffer` of another class, or a `Buffer` of scalars of another element, or one whose length is
  no whole number of the vector's components.
- a `Buffer` where no array with no size is taken, a storage binding of a stated size among them:
  `move(): parameter "p" takes no storage array, and got Buffer<Particle>. A Buffer is an argument
  where the function or the entry takes an array with no size of its class.`
- a `Buffer` for a parameter that is no number, vector, `bool`, key or matrix of `f32`, or a
  `Buffer` of another element or of more than one element for one that is: `` trace(): parameter
  "m" (mat3x3) takes a Buffer of one mat3x3, or of 9 f32 numbers; got a Buffer of 8 f32 numbers. ``
- a `Buffer<bool>` for an array, since no `array<bool>` exists, and a `Buffer<K>` or a matrix
  `Buffer` for an array of another element: `` sumf(): parameter "xs" (array<f32>) takes no Buffer
  of 1 bool: no array<bool> exists, since a bool has no storage layout (change 0138, Amendment
  A12, decision 4). ``

A call on a resource that writes a plain array with no size waits (change 0138, Amendments A10
and A11, Q7): it returns a promise, fills the array in place when it has run, and gives its result
as plain data, as a call with plain data does. A held length `{ array, length, offset? }` takes a
`Buffer<u32>` as its `length` (Amendment A10, confirmation item 3), and a call with one is a call
on a resource.

A kernel function that returns a value, called on a resource, returns its result at once as
`Buffer`s made on the call's device (change 0138, Amendment A10, Q-C; Amendment A11, Q6; Amendment
A12, decision 4): a `Buffer` of one element for a number, a vector, a `bool`, a key or a matrix of
`f32`, a `Buffer` of `N` elements for an `array<T, N>` of them, one `Buffer<S>` of `N` elements for
an `array<S, N>` of structs, and for a struct an object of them with the struct's own fields. A
`Record` is an object with a `Buffer` for each member, and a nested struct is an object of its
own:

```ts
// shade: interface Box { min: vec3<f32>; max: vec3<f32> }
//        interface Stats { box: Box; hist: array<u32, 8>; count: u32 }
//        export function stats(ps: array<Particle>): Stats { … }
const s = stats(ps); // at once
s.hist; // Buffer<u32> of length 8
s.count; // Buffer<u32> of length 1
s.box.min; // Buffer<vec3<f32>> of length 1
const [n] = await s.count.read(); // a Uint32Array of one element
```

A number or a vector parameter takes a `Buffer` of one element of its scalar, which the call reads
when it runs, so a result is another call's argument: `damp(ps, energy(ps))`.

Each kind reads as its host value does (change 0138, Amendment A12, Q1 to Q7, B2-1 and B2-2):

| Kind | Result | `read()` gives | `at(i).get()` gives | Another call takes it as |
| --- | --- | --- | --- | --- |
| `bool`, `vecN<bool>` | `Buffer<bool>`, `Buffer<vec3b>`: one `u32` word of 0 or 1 for each component | a `boolean[]`, the components one after another | a `boolean`, or a `boolean[]` | a `bool` or `vecN<bool>` parameter; no `array<bool>` exists |
| `matCxR` of `f32` | `Buffer<mat4x4>`; `length` counts matrices | a `Float32Array`, column-major, with no padding | a `Float32Array` of one matrix | a matrix parameter (one matrix), an `array<matCxR>` (`N`), padded at the call |
| key `K` | `Buffer<K>`: one `u32` id for each element | a `K[]` of the member strings | a member string | a parameter of `K`; an `array<K>`, the ids as they are |
| `Record<K, T>` | an object of `Buffer<T>`, one for each member | each member's `read()` | as `T` gives | each member's `Buffer` where `T` is taken |
| `array<S, N>` | one `Buffer<S>` of `N` elements | an `S[]`: instances of an exported class, or plain objects | the struct accessor | an `array<S>` parameter |

A matrix parameter also takes a `Buffer<f32>` of exactly its `C * R` components, column-major, and
an `array<matCxR>` a `Buffer<f32>` whose length is a multiple of `C * R`. The struct accessor of a
`Buffer<S>` gives a matrix field's view with each column at its stride, as `get()` of a matrix
field of a `Buffer` of structs does. An `S` that holds a `bool` has a layout of its own, each `bool`
one `u32` word: its `read()` and `at(i)` work, and no parameter takes it. A key field of an `S`
reads as its member, and an `array<S>` takes the ids, as a plain array of `S` holds them:

```ts
// shade: export function test(ps: array<Particle>): bool { … }
//        export function pose(ps: array<Particle>): mat4x4<f32> { … }
//        export function top(ps: array<Particle>): array<Particle, 4> { … }
//        export function aim(ps: array<Particle>, m: mat4x4<f32>): void { … }
//        export function step(ps: array<Particle>, dt: f32): void { … }
const b = test(ps); // Buffer<bool> of 1
const [ok] = await b.read(); // a boolean
const m = pose(ps); // Buffer<mat4x4> of 1
aim(ps, m); // the result is an argument of a matrix parameter
const best = top(ps); // Buffer<Particle> of 4
step(best, 1 / 60); // an argument of an array<Particle> parameter
```

A call that takes no `Buffer` and no `Uniform` is the call of §65 and §67, as before.

A recorded call that fails when it is submitted throws at the next `read()` or call, with the line
of the failed call. A `Buffer` that the failed call wrote keeps the error. Each later call that
takes it, and its `read()`, throw it until `set(data)` or `resize()` gives the buffer new values
(the owner's decision of 2026-11-11). A recovery goes in this order:

1. A call that writes `ps` fails when it is submitted.
2. `ps` leaves the window, so `get()` reads the region again: what it held before the writing
   calls not yet read back.
3. `ps.set(data)` or `ps.resize(n)` gives `ps` new values.
4. The next `read()` or call, wherever it is, throws the error once, unless one threw it since the
   failure. A call with plain data and a draw count as calls.
5. The call after it works.

In the body of today's `fuse` scope, a call that takes a resource throws a `TypeError` at the call
(milestone 4 of change 0138). A draw takes no resource yet. A recorded call runs
on the device of its owned resources (R3; the default device, below). On WebGL2 the end of a
submission flushes each context that its recorded calls used. A `read()` of what such a call wrote
waits on a fence (Amendment A5, default 6). A lost context ends the wait, since the values are on
the host already. A call with plain data only places no flush and no fence. The WebGL2 tier still
reads back inside the call, and the fence is made at `read()`, not at the end of the submission:
deviation D-c of change 0138 is closed in form only, and that remainder is open.

**Exported bindings** (change 0138, R10; Rule 6.1). A binding the shader module exports is a host
resource. `export declare const camera: uniform<Camera>` is a `Uniform<Camera>` in the host, and
`export declare const ps: storage<array<Particle, 64>, "read_write">` a `Buffer<Particle>` of 64
elements, each laid out by the exported class's layouts and made once by the generated module.
`export declare const all: storage<array<Particle>, "read_write">`, which states no size, is a
`Buffer<Particle>` whose length the host sets (Amendment A3).

```ts
// scene.shade.ts
export class Camera {
  pos: vec3 = vec3(0.);
  time: f32 = 0.;
}
export declare const camera: uniform<Camera>;
```

```ts
// host.ts
import { camera } from './scene.shade.ts';

camera.pos.set(0, 2, 5); // a field, through its accessor
camera.set({ time: now / 1000 }); // `camera = …` is a type error: an import is read-only
```

```ts
// scene.shade.ts
export declare const all: storage<array<Particle>, "read_write">;
```

```ts
// host.ts
import { all } from './scene.shade.ts';

all.resize(1024); // 1024 zeroed elements
all.at(0).pos.set(0, 1, 0);
all.set(loaded); // or: the length of `loaded`, and its values
```

The shader file does not state the size of `all`, so the host sets it with `resize(n)` or
`set(data)`. Until then `all.length` is 0, and `at` and `read` throw a `TypeError` that names the
binding: `all.at(): all is a storage array with no size that scene.shade.ts exports, and its
length is not set. Call all.resize(n) or all.set(data) first.` A length of 0 that the host set is
a length: `read()` then gives an empty array. A storage array that states its size keeps it:
`ps.resize(8)` on the 64 elements above throws a `TypeError`, and so does a `set(data)` of
another length.

The binding lives as long as its module. Its type has no `dispose()` and no `[Symbol.dispose]()`,
`Omit<Uniform<Camera>, 'dispose' | keyof Disposable>` in the view, so `camera.dispose()` and
`using c = camera` are type errors; at run time its `dispose()` throws a `TypeError` (Amendment
A5, D7). `HostFace.exports` reports the binding as a `resource`, with its class and its length
(D6). A field of the binding's class named like the accessor's own member is refused on the
field's declaration, in the compiler and in the editor:

```ts
// scene.shade.ts
export class Camera {
  pos: vec3 = vec3(0.);
  dispose: f32 = 0.; // TS8079: the accessor's own method
}
export declare const camera: uniform<Camera>;
```

`"Camera.dispose" is named like the host accessor's own method "dispose": "camera" is a binding the
module exports, a Uniform<Camera> in the host, whose fields are properties of that accessor.
Rename the field (Rule 6.1).` (`TS8079`). The names are `set` on the binding's class and on every
struct it holds, and `needsUpdate` and `dispose` on the class of a `uniform<T>` itself; a storage
array's element may have a field `dispose`. An inherited field is named in the class that
declares it, and a binding exported under another name (`export { camera as cam }`) by that name.
Only a binding that is a host resource is read: a class that no exported binding holds, and the
class of a binding that is no resource (a class the module does not export, an abstract class),
may have such a field. A scalar, a
vector, a struct no exported class declares, an array of scalars or vectors, one `storage<T>`, a
texture and a sampler have no resource of their own yet: the view declares each `never`, with the
reason. An entry call takes an exported `Uniform` and an exported storage array with no size
as they are in its bindings object, and a kernel function that returns nothing takes an
exported resource as an argument (above). For an exported storage array of a stated size, an entry call refuses the
`Buffer` itself with a `TypeError`, and takes a plain array of its elements as before (deferred
question 5 of change 0138).

**The default device** (change 0138, Amendment A2; Rule 11.8). A device is opened by
`createDevice()` alone. `using _ = device.use()` makes it the device in use until the end of the
block (the default device of Amendment A2), uses nesting, and `texture({ size, format })` makes a
texture on it; with no device in use, `texture()` throws a `TypeError`. Where the `lib` declares no `Symbol.dispose`, call `dispose()` on
the handle `use()` returns.

Data decides the device of a call (change 0138, R3):

- `zeros()`, `array()` and `uniform()` make what they make on the device in use, or on the default
  owner when no device is in use. What they make stays that device's after the block.
- In a block, `array(xs)` and `array(length, element)` make that device's `Buffer`, as
  `device.array()` does.
- A kernel call or an entry call runs on the device of its owned resources (its `Buffer`s and
  the textures a device made), else on the device in use, else on the default owner.
- A `Uniform` takes no part in that choice (Amendment A8). A call copies its value, so it joins a
  call on any device (deviation D-b of change 0138).
- A call that takes owned resources of two devices is a `TypeError` at the call that names both.
  It changes no `Buffer`.
- An exported binding belongs to no one device. Each device whose call takes an exported storage
  array keeps its own copy. That copy takes the dirty ranges the host set since its last call, and
  the whole array after `read()` lands what a call on another device wrote.
- After a call on one device writes an exported storage array, a call on another device is a
  `TypeError` until `read()`.
- A draw, and every call of a `fuse()` scope of `typeshade/fuse`, keep the default owner, in a
  block too (deviation D-h of change 0138, open).

The uses are one stack for each instance of the runtime module, not one for each async task. So
while a task awaits inside a block, a resource that another task makes, or a call with no owned
resource that it makes, takes that block's device. Caution, not a promise of Rule 11.8: do not
await inside a block while other tasks may make resources or calls.

**The name** (Rule 3.8). A shader module a host imports is named `*.shade.ts`. The plugin refuses
a `.ts` the bundle reads that begins with `"use typeshade"` under any other name, with the
rename. A module with a compile error fails the build with each `TS80xx` diagnostic at its file,
line and column. A `.shade.ts` that imports another shader module is compiled with it (§68): the
plugin reads each file the module imports from disk, a package's found in `node_modules` from the
module's directory up, and hands each to the bundler to watch, so an edit to the imported file
rebuilds the importer. The view names the module's own exports and what it re-exports, and a
struct another file declares is written into it as its host type, so a view never imports another
view. A host file that imports a package's `.shade.ts` itself is not supported yet: the plugin
writes a module's view beside it, and a package's directory is not the project's to write.

**What ships.** The plugin writes the CPU tier's code into the module the bundler reads, as module
code, with no `new Function`, so a strict content security policy is no obstacle. That module
imports `typeshade/runtime/internal`, the op library it runs on, and nothing of the compiler.
The GLSL of each kernel loop and of each fragment entry is not in that module: it is in a second
module of the same file, which the module imports when the WebGL2 tier first runs a program of it
(change 0183). A page on WebGPU or on the CPU tier never loads it. The plugin serves the second
module as the same file with the query `typeshade-gl`, and a call keeps its contract, since the
WebGL2 tier already loads its own code before it runs. The default export, the program's manifest,
holds its GLSL as it did.

The body of each kernel function and each entry, the CPU-tier form, is not in that module either
in a build. It is in another module of the same file, with the query `typeshade-cpu`, which the
module imports when the CPU tier first runs a call of the module, and the CPU tier awaits it
before that call (change 0195). The functions that every tier needs stay in the module and stay
synchronous: a helper, a constant, a class member, a parameter default and the range of a kernel
(Rules 8.20, 8.21). A page on WebGPU or WebGL2 never loads the CPU-tier form, and a call on those
tiers never waits for it. In a bundler that splits, the CPU runtime, the libm and the CPU device
load with it, not with the page. `vite dev` keeps the whole form in the module.

**Without Vite** (change 0062). A tool that runs host code without Vite, such as a playground in a
browser, computes the face with `hostFace` from `typeshade/language-service`:
`hostFace(source, { fileName, readDocument })` returns the host view a type checker reads
(`view`), the generated module (`code`) and the module's `diagnostics`, with `readDocument`
reading each file the module imports from where the tool keeps it. The tool gives the generated
module the package's `typeshade/runtime/internal`, as a bundler does; that specifier is what a
generated module imports, not API for a host to import.

An exported function that the host's shader text supplies (§79) is `never` in the host view, since
it has no body for a host call to run. So is an exported helper, kernel function or class member
that reaches one, with the reason; an entry keeps its type. An exported global of that text is `never`
too, since a host file has no value to read. A build of a module in which a function uses a
host symbol writes the module and notes each symbol and its line. The call of an entry of it is refused (§67),
while the import and a kernel function that reaches no symbol work.

## 65. A loop that runs as a kernel

A function that takes an array with no size, `array<T>`, or a 2D storage texture,
`texture_storage_2d<F, A>` (change 0077), and is exported is a **kernel function** (Rule 8.22).
A sampled texture alone makes none: an exported helper that reads one stays a helper an entry
calls. Its array is the caller's storage, read and written in place (§70, change 0142); each `for` at the
top level of its body is a loop that can run on the GPU, one invocation per iteration, when the
compiler proves that no iteration touches what another one does. No `compute` call, no binding and no
`global_invocation_id` is written:

A kernel function's trailing parameter that has a constant default is optional in the call too: `fillRandom(xs: array<f32>, seed: f32 = 0)` is declared `fillRandom(xs: Float32Array, seed?: f32)` in each overload, and `fillRandom(xs)` runs with `seed` 0 (change 0164, Rule 8.21).

```ts
"use typeshade";

export function height(p: vec2, k: vec4): f32 {
  return k.x * sin(p.x * k.y) + k.z * cos(p.y * k.w);
}

export function render(k: vec4, size: u32, out: array<f32>) {
  for (let i: u32 = 0; i < size * size; i++) {
    const p = vec2(f32(i % size), f32(i / size)) / f32(size);
    out[i] = height(p, k);
  }
}

export function total(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x;
  }
  return s;
}
```

**The array parameter** (Rule 8.23, changes 0138 and 0142). An array with no size is the
caller's array, as a JavaScript array is. The author writes no qualifier. The body writes
`out[i]` and reads `xs.length`, and the call, when the host makes it, writes the host's array
in place. Nothing is zeroed before the body runs, and nothing is lost: a write to an array
parameter is a write to the caller's array (§70). `return xs` gives the same array, or the
same `Buffer`. Any other function that takes an array with no size is refused as not supported yet (TS8020,
§20).
A fixed-size array parameter, `array<T, N>`, is an object too (Rule 8.8, change 0142).

```ts
export function scale(xs: array<f32>, k: f32) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = xs[i] * k; // the caller's array
  }
}
```

**An array the function makes and returns** (Rule 8.23, proposal 0114, S5, slices 1 and 2). A
kernel function may make the array it returns instead of taking it: one `const` at the top of its
body, before its first loop and its first store, `new Float32Array(n)` (zeros) or
`new Array(n).fill(v)` (`n` copies of `v`, or for a struct `n` references to one object, as
JavaScript's `fill` gives), of `f32`, `i32` or `u32`, of a vector of them, or of a struct whose
fields are these, returned on every path. It
takes no array parameter to be a kernel function. `n` reads the value parameters, their
components and fields, module constants, the `.length` of an array parameter, literals and
top-level `const`s of these, with `+ - * / % min max`; `v` reads the same, and may be a vector or
a struct built of them (`vec4f()`, `{ a: s, c: 3 }`). The host evaluates `n` and `v` before the
call and throws a `RangeError` for a length that is negative or not an integer. The call binds the array
as an array parameter of its own, checks each index a loop writes against `n` (the `TypeError`
names "the array it returns"), and resolves to a new array the caller owns, in the form an array
parameter of the same element takes: the scalar's typed array for a scalar or a vector element, a
vector's components one after another (`Float32Array` for `vec4f[]`, `3n` numbers for `vec3f[]`),
and an array of objects for a struct, instances of its class when the module exports one:

```ts
export function render(k: vec4, size: u32): f32[] {
  const out = new Float32Array(size * size);
  for (let i: u32 = 0; i < size * size; i++) {
    const p = vec2(f32(i % size), f32(i / size)) / f32(size);
    out[i] = height(p, k);
  }
  return out;
}
// host: const img: Float32Array = await render(k, 512);
```

A struct fill shares one object, as JavaScript's `fill` does (proposal 0114, Amendment A8, item
4): in the result, the elements the run does not write as a whole are one object, the caller's
own object when `v` is a struct parameter or a field of one, and each element the run writes as
a whole (`out[i] = w`) is its own object. Where the compiler cannot prove that the run writes
every element, the kernel records a written mark for each element, and the host reads the marks.
A vector is a value, so a vector fill shares nothing:

```ts
export function evens(n: u32, s: f32): Q[] {
  const out = new Array(n).fill({ a: s, c: 3 });
  for (let i: u32 = 0; i < n; i++) {
    if (i % 2 == 0) {
      out[i] = { a: f32(i), c: i };
    }
  }
  return out;
}
// host: const r = await evens(5, 0.5); r[1] === r[3], and r[0] !== r[2]
```

Not supported yet, each refused with `TS8099` and a sentence that names the form:
a whole write of a struct element whose object the compiler cannot tell is new to that element
(`out[i] = w` where `w` is a parameter, another element or a `const` declared before the loop),
an element that is a matrix, a `bool`, a key or an `f64`, or a struct that holds one, a write to
a field of an element of a struct array that `fill` made (`out[i].a = x`: JavaScript's `fill` puts
one object in every element, and one object under two names waits for change 0142, stage 3;
write the whole element, `out[i] = { a: x, c: 3 }`), a fill value that calls a class's
constructor, such an array in a helper or an entry, one made under a
branch, inside a loop or after a loop or a store, a length that reads another operand,
`Array.from({ length: n }, f)` with such a length, another `return`, `out.push(v)` on such an
array, a second name, an argument of a call or a local function that uses it, and a 2D storage
texture beside it. A call inside
`fuse()` throws a `TypeError` that says so. Each tier runs the call as it runs the function with
an array parameter of `n` elements in place of `out` (Rule 11.8; proposal 0114, Amendment A1,
item 8): WebGL2 draws a loop that writes an `f32`, `i32` or `u32` element at `i` into the data
texture, 2048 columns or more, and a vector or a struct element runs on the CPU tier there.

Called on a resource (§64), the function returns at once a new `Buffer` on the call's device,
which the caller owns and disposes (Rule 11.8; proposal 0114, Amendment A1, item 7): a `Buffer`
of the scalar for a scalar or a vector element (a `Buffer<f32>` of `4n` elements for `vec4f[]`),
and a `Buffer<C>` for an element of an exported class `C`. Another call takes it as an argument,
and `read()` gives its values. The call checks each index against `n` at the call:

```ts
const xs = array(new Float32Array([1, 2, 3]));
const once: Buffer<f32> = scaled(xs, 2); // no await: a call on a resource does not block
const twice = scaled(once, 10);
await twice.read(); // Float32Array [20, 40, 60]
```

With a length of 0 such a call throws a `RangeError`: a `Buffer` of length 0 is not supported
yet. It throws a `TypeError` that says it is not supported yet for an array the function grows
with `push`, a struct fill whose unwritten elements share one object, a struct of no exported
class, and a length or a fill value that reads a resource; the host view gives such a
parameter no `Buffer`.

A call on a resource that also writes a plain array waits (change 0138, Amendment A11, Q7).
Its promise gives the array the function makes as plain data, the typed array or the array of
objects of a call with plain data, and not a `Buffer`. It fills the plain array when it has
run (change 0114, Amendment A13).

**An array the function grows with `push`** (Rule 8.23, proposal 0114, S5d). The `const` may
also start empty, annotated with an array with no size of an element a made array may hold
(above), `const out: f32[] = []`, and the function's `for` and `for…of` loops at the top level of its body
push onto it, and so do a loop nested in one and a loop under a top-level `if` whose condition reads
only the operands a length reads (proposal 0114, Amendment A12, form 2). The compiler computes the
capacity: for each push, the product of the trip counts of every loop around it, summed over the
pushes (a push under an `if` inside a loop counts as one). A loop under a top-level `if` counts only
when the host finds the branch taken. A trip count reads only the operands a length reads (above),
which an outer counter is not, except for a loop nested in a top-level loop of a function the call may run twice (below). The host counts the capacity exactly, with no
wrap, and reserves that many elements. A capacity past 4294967295, or past what one host array of
the element holds, in a function that Route 2 does not serve, runs the function as Route 3 below
when the runtime's tier list holds the CPU tier (proposal 0114, Amendment A17, R3-Q1). Where the
list holds no CPU tier, the call throws a `RangeError` that names the function, the array and the
capacity before anything runs, since a length past that limit is not supported yet. The pushes
append in the order a sequential run makes them (below), and the call resolves to a new array of
exactly the elements pushed, in the made array's form. Pushes of a struct keep JavaScript's
objects (Amendment A8, item 4): when every push pushes one `const` object declared at the top of
the body, which only the pushes use, the elements are one object, and a push of a new object
each time gives each element its own. `out.length` in the body reads the number pushed so far,
and a loop that reads it runs on the CPU (`TS8070`), as for any array a loop pushes onto:

```ts
export function render(k: vec4, size: u32): f32[] {
  const out: f32[] = [];
  for (let i: u32 = 0; i < size * size; i++) {
    const p = vec2(f32(i % size), f32(i / size)) / f32(size);
    if (height(p, k) > 0.) {
      out.push(height(p, k));
    }
  }
  return out;
}
// host: const kept: Float32Array = await render(k, 512);
```

Not supported yet, each refused with `TS8099` and a sentence that names the loop or the form: a
push outside every loop; a loop at the top level whose start or bound reads another operand, a
range the device holds included, unless the bound reads the length of the array itself (Route 3,
below); an element a made array may not hold (above); pushes of
a struct that the compiler cannot tell are one object or new ones (one object mixed with new
ones, or one the body changes); a read or a write of an element before the first loop; and a
local function that uses the array.
A loop nested in a top-level loop may start or end at the counter of a loop around it, or at an
element of an array parameter, when the function qualifies for a count pass (proposal 0114,
Amendment A12, form 2, Route 2): the proof of Rule 8.22 accepts every loop, the only write of the
function is the push onto this array, every push is a statement, the body reads no element of the
array, an element of an array parameter is read only at the counter of a loop up to that array's
length, or at the counter of the top-level loop that holds the read when no element is read in that
loop's start or bound and the function has a GPU plan, and only the return follows the loops. For
the second form the call checks the array against the indices the loop reads before it runs the
function, and an array too short for them is a `TypeError`, not a read past its end. A read of a
loop whose range the device holds is not checked, so that loop does not take the second form. The call runs the function once to count the pushes
(a `u32` that stops at 4294967295), reserves exactly that many elements and runs it again. A count
of 4294967295 or more throws a `RangeError` before the second run, and a second run that pushes
another count throws an `Error`. On WebGPU the first run dispatches only the count and scan steps and
reads the total; on every other tier it is the function's run on the CPU tier. Any other loop that
pushes onto the array or writes an element of it that can append takes Route 3 (proposal 0114,
Amendment A12, section 1): a `while`, a `for` that is no count from a start to a bound by a
constant whole step or whose body writes its counter, a loop inside such a loop, and a loop under a
`switch` or under a branch inside a loop; a loop nested in a top-level loop whose start or bound
reads a value no route can size (the counter of a loop around it, an element of an array
parameter) in a function that does not qualify for a count pass; a loop under a top-level `if`
whose condition reads another operand; a top-level loop whose bound reads `out.length`; and a write
the compiler cannot prove below the length in a loop inside another loop or under a branch. A
`do … while` stays refused by the front end (TS8099). The call reserves no capacity, runs the
function once on the CPU tier, which appends in the order of a sequential run, and resolves to a
new array of exactly the elements pushed. Where the proof accepts every loop and the function
could otherwise run on a device, the compiler warns (`TS8070`, §7) on the first loop whose start or
bound it cannot read. A function that Route 1 sizes past the limit and Route 2 does not serve runs
the same way at the call, when the runtime's tier list holds the CPU tier (above). A length of 4294967295 or more throws the `RangeError` of the count
pass, and a host that cannot hold the elements pushed throws a `RangeError` that names the
function, the array and the length it reached. No GPU tier runs it: the reason names the loop or
the array, and growing an array during a run on WebGPU or WebGL2 is not supported yet (the heap
OD-10 names). The host value, the tiers and the other refusals are those of the made array above.

```ts
export function repeated(xs: f32[], counts: u32[]): f32[] {
  const out: f32[] = [];
  for (let i: u32 = 0; i < xs.length; i++) {
    for (let j: u32 = 0; j < counts[i]; j++) {
      out.push(xs[i]);
    }
  }
  return out;
}
// counts[i] is checked at the call: a counts shorter than xs throws before anything runs.
// TypeError: repeated(): parameter "counts" holds 1 elements, and loop 1 reads it at indices 0 to 2.
```

An element of the array reads and writes as in JavaScript (proposal 0114, Amendment A12): a read
needs an index below the length, a write an index at most the length, and a write at the length
appends as `push` does. An index the compiler proves below the length (the counter of a loop up
to `out.length` from 0) runs on every tier, as on an array parameter. Any other index is checked
at the call on the CPU tier only: the function runs on the CPU, each such write counts as one push
in the capacity, and an index past the length throws a `RangeError`, before the caller's arrays
change:

```ts
export function keepScaled(xs: f32[], t: f32): f32[] {
  const out: f32[] = [];
  for (const x of xs) {
    if (x > t) {
      out.push(x);
    }
  }
  for (let j: u32 = 0; j < out.length; j++) {
    out[j] = out[j] / t;
  }
  return out;
}
// out[j] is proved below the length: the second loop runs on WebGPU too.
// out[k] = v after the loops runs on the CPU, and throws for k > out.length:
// RangeError: f(): "out[k]" writes index 9 of "out", whose length is 5 there. A write past the length is not supported yet.
```

A texture, a storage texture, a `Map` and a `Set` are the caller's too, with no qualifier. A
push to an array parameter, `out.push(v)`, writes the caller's array as an element write does.
A kernel function is emitted by no target and is not called from another function (Rule 8.6);
`height` above is an ordinary function both the loop and the host can call.

**The body** is scalar statements, then the loops, then stores into elements of its arrays and an
optional `return` of scalars (change 0094). After the last loop, `a[k] = e`, or `a[k] += e` and
the other compound forms, stores into an element of an array parameter. `k` and `e` may read the
function's scalars, what its loops reduced, `out.length` of an array a loop pushes onto (below)
and the elements of its arrays, and the stores run in the order you write them:

```ts
"use typeshade";

export function sumInto(xs: array<f32>, sums: array<f32>) {
  let s = 0.;
  for (let i: u32 = 0; i < xs.length; i++) {
    s += xs[i];
  }
  sums[0] = s;
}
```

A store whose index is past the array's end is dropped on every tier, so `a.length` after it is
still the array's length. A function with no loop may be scalar statements and such stores, such
as `wg[0] = (count[0] + 63) / 64;`, and runs on the GPU as one invocation. A statement before the
last loop that writes an array, or one that is neither a loop, a scalar statement nor such a
store, runs the whole function on the CPU, and so does a loop that reads what an earlier loop
reduces: split the function.

**A trip count read from an array** (change 0094). The statements before a loop, its start and
its bound may read the elements of the function's arrays, and what an earlier loop of the same
call wrote, `out.length` of an array an earlier loop pushes onto included; not a texture. The
loop's range is then the device's, and the loop runs on the GPU from a count no host reads:

```ts
"use typeshade";

export function gather(count: array<u32>, list: array<u32>, xs: array<f32>, out: array<f32>) {
  const n: u32 = count[0];
  for (let j: u32 = 0; j < n; j++) {
    out[j] = xs[list[j]];
  }
}
```

The host cannot check such a loop's writes before it runs, since it does not know the trip count:
a write past an array's end is dropped on every tier, so `out.length` after it is still the
array's length, and the call throws no `TypeError` for it. A loop whose range reads only the
arrays' `.length` and the scalars keeps the check below. In this version a loop over such a range
that pushes or reduces, stores into a texture, writes an array through an argument that a function writes, or
writes an array the statements before it read, and such a range in a function that takes a `Map`
or a `Set`, run the whole function on the CPU, and the view's comment says why:
`It runs on the CPU only: loop 1 reduces "s" over a trip count it reads from an array, and the call
sizes the partials of a reduction from a trip count the host knows.`

**Private input layout** (change 0082, Rules 8.21 and 8.23). A read-only array of flat objects
with `f32`, `i32` or `u32` fields can upload only the fields the kernel reads. Live fields
stay in declaration order in one compact AoS buffer. The compiler combines reads from all
loops and known helpers. A whole-object escape or an unsupported use keeps full AoS.
Zero live fields and fully live objects also keep the original layout. Every declared host
field is still checked, including one the upload omits.

This optimization applies to ordinary calls with plain-data inputs. Packing still reads
and checks every logical field in its original order, including accessor and inherited fields.
Ambiguous aliases and written object arrays retain full AoS. Fusion facts remain available on an ordinary projected call.
Calls on a `Buffer` and fused calls use the original variant, and the planner reads its full-layout facts (change 0085). Entry bindings,
reflection, manifests and raw bytes keep their exposed layouts. No multi-column SoA policy
is selected. A smaller upload is a memory result; complete-call speed requires measurement.

**The proof** (Rule 8.22) accepts a loop when:

- R1: it is a counted `for` (Rule 7.5), or a `for…of`, that steps by adding a constant; a
  `while` and a `for` that is not counted are open loops, and run on the CPU (change 0136);
- R2: nothing returns from it or breaks out of it;
- R3: each write lands on a name declared inside it; on an outer array at `a*i + c`, at one index
  whose coefficient of `i` is loop-invariant, or at `i*W + x` over a nested loop of `x` below `W`,
  with one `W` for the whole loop; on a texture at `vec2(i % W, i / W)`; on a variable it
  combines, `s += e` (or `*=`, `&=`, `|=`, `^=`, `s = min(s, e)`, `s = max(s, e)`, and no `*`
  with a matrix); or on an
  integer array combined at any index, `bins[k] += 1`; or on an array parameter the loop only
  pushes onto, `out.push(v)` (below); or on a `Map` or a `Set` parameter it adds to,
  `m.set(k, v)` or `s.add(k)` (§74). An index is read through the constants it
  names, so `const at = y * w + x; out[at] = …` and `out[row + x]` over `const row = y * w` are
  `out[y * w + x]`. A width that changes from row to row is refused, since rows of different
  widths overlap: `out[y * (h - y) + x]` over `x < h - y` writes `out[3]` from rows 0 and 1 when
  `h` is 4 (issue #398);
- R4: an array it writes is read only at an index it writes, a texture it stores into is loaded
  only at a coordinate it stores at, a combined variable is not read, an array it pushes onto
  is not read at all, its `.length` and the value `push` returns included, and a `Map` or a `Set`
  it adds to is not read (`has`, `get`, `size`);
- R5: a function it calls writes no module variable and no binding;
- R6: it has no barrier, no workgroup memory and no `console` call.

A method that changes its object, called on an element of an array parameter, is a write to that
element at that index, as an object argument that a function writes is (Rule 8.29), so `voices[v].tick()` is a write
at `v`, which R3 admits.

**A loop the proof refuses runs on the CPU**, with a warning, TS8070, on the loop. The program is
correct either way. The first sentence names the line and your names, and the second the remedy:

| Rule | Warning                                                                                                                                                                      |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1   | `This loop runs on the CPU because it is an open loop, a while or a for that is not counted, whose trip count is known only when it ends. A counted for loop runs on the GPU.` |
| R1   | `This loop runs on the CPU because "stride /= 2" does not step through a range of indices. Step by adding a constant.`                                                       |
| R2   | `This loop runs on the CPU because line 9 returns from inside it, so whether an iteration runs depends on the ones before it. Record the result in an array and read it after the loop.` |
| R3   | `This loop runs on the CPU because line 49 writes "nearest", which the next iteration reads. Declare it inside the loop, or combine it with one of += *= min max & \| ^.`   |
| R3   | `This loop runs on the CPU because line 2 writes "v" with a matrix product, which depends on the order of the iterations. Declare it inside the loop if each iteration starts it over.` |
| R3   | `This loop runs on the CPU because its header, on line 4, calls a function that writes "c". Make that call before the loop.`                                                |
| R3   | `This loop runs on the CPU because line 4 writes "b[idx[i]]", an element two iterations can share. Write at an index made from "i".`                                        |
| R4   | `This loop runs on the CPU because line 9 reads "out[i - 1]", which another iteration writes. Read from an array the loop does not write.`                                  |
| R5   | `This loop runs on the CPU because line 7 calls "tally", which writes "calls". Return the value from "tally" and combine it in the loop instead.`                           |
| R6   | `This loop runs on the CPU because line 5 calls console.log, whose lines would print in another order on the GPU. Log after the loop.`                                      |

The editor shows the same warning. Only a kernel function's loops are candidates: a loop in an
entry, a helper or a fragment shader stays per-invocation code, as it always was.

**The workgroup size.** A kernel function's workgroup size is the compiler's choice: in this version 64 for a loop that does not reduce (Rule 8.22). A kernel function may state the size with the optional attribute `@workgroup_size([128])` on its declaration, `@workgroup_size([128]) export function scale(xs: array<f32>) { … }` (change 0130): one whole number in the array, or a `u32` or `i32` module constant, as `@compute` reads its extent (§3). Each loop that does not reduce runs at that size on WebGPU. A loop that reduces runs in workgroups of 256 (Rule 7.2), so a size on a function with such a loop is refused:
`"total" has a loop that reduces, which always runs in workgroups of 256. Declare "total" without workgroup_size, or put the reduction in a function of its own.` (`TS8077`). A function takes at most one `@workgroup_size([n])`: a second one is refused (`TS8028`) on the second attribute, in the compiler and in the editor, and the text names the attribute to delete (§3; change 0130, amendment A1). The size changes how long a loop takes. It does not change what the loop writes, since each element comes from its own index. WebGL2 and the CPU tier have no workgroup and ignore it.

**The call.** A host file imports a kernel function like any export (§64) and awaits it:

```ts
import { render, total } from './terrain.shade.ts';

const img = new Float32Array(512 * 512);
await render([1, 0.5, 2, 0.25], 512, img); // each loop ran on the GPU; img is filled in place
const sum = await total(img); // a reduction: a tree per workgroup, then its partials
```

It is asynchronous from the start, and it returns `Promise<void>` or `Promise<R>` for a result.
Each array it writes is read back into yours in place. A call that takes a `Buffer` or a `Uniform`
returns nothing and does not block, and a `Buffer` it writes keeps the values until `read()` (§64).

| Parameter                           | Host value                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| a value (`f32`, `vec4`, a struct…) | the host value §64 gives it                                                       |
| `array<f32>`, `array<i32>`, `array<u32>` | `Float32Array`, `Int32Array`, `Uint32Array`                                  |
| `array<vecN>` of those              | the scalar's typed array, `N` numbers per element; the call pads a `vec3` element. `.length` counts vectors (change 0068). |
| `array<S>`, a struct                | an array of objects                                                               |
| `array<f32>`, `array<i32>`, `array<u32>`, `array<vecN>` of those | also a `Buffer` of the scalar, and for a vector a `Buffer<vecN>` (below; change 0138, Amendments A10 and A11) |
| `array<S>`, or a struct `S`, of an exported class | also a `Buffer<S>`, or a `Uniform<S>` (§64) |
| an array a loop pushes onto | any of the above, or `{ array, length, offset? }`: the array with its held length (below, change 0094) |

**Where it runs.** When the proof accepts every loop of the function, each loop is one dispatch
on WebGPU, one invocation per iteration, in order; the call reads back what each loop wrote
before the next. Before anything runs it checks each array against the indices a loop writes or
reads at `a*i + c`, and refuses one too short (`render(): parameter "out" holds 10 elements, and loop 1
writes it at indices 0 to 4095.`). Otherwise, and wherever there is no WebGPU, the whole function
runs on the CPU tier (Rule 11.7), and the view's comment says why. The device is the call layer's:
the one `configure({ limits, features })` asks for (change 0051), and `callDevice()` reports it.

The stores after the last loop (change 0094) are one more dispatch, of one invocation, after the
loops. WebGL2 draws the loops and then runs the stores on the CPU tier over its copies of the
arrays; a function with no loop has nothing to draw, so it runs there on the CPU tier. The CPU
tier runs the function as written. A function that stores after its loops runs on the CPU tier,
and the view's comment says why, when a statement after its loops reaches an array a loop
scatters into or reads a texture, and when the function also takes a `Map` or a `Set`. On a
device that allows a stage fewer storage buffers than that entry binds (every array, the partials
of each loop that reduces, and the length words below), the call runs on the next tier and says
why: `sumInto(): no tier it may use can run it (webgpu: its stores after the loops bind 3 storage
buffers, and the device allows 2).`

A loop whose trip count is read from an array (above) runs on WebGPU from counts the device
computes. Before the loop, an entry of one invocation runs the statements before it over the
arrays and writes the loop's start, its trip count and the workgroups of its dispatch into a
buffer the call makes; the call dispatches the loop with `dispatchWorkgroupsIndirect` from that
buffer, in the same submission, and reads nothing back. A trip count of 0 dispatches no workgroup.
The range of a second loop is computed after the first loop has run, so it reads what the first
wrote. WebGL2 computes the range on the CPU tier from its copies of the arrays, brought up to date,
and draws the iterations inside the array the loop writes; the CPU tier runs the function as
written. On a device that allows a stage fewer storage buffers than such a loop's entries bind,
the call runs on the next tier and says why: `gather(): no tier it may use can run it (webgpu:
loop 1 reads its trip count from an array, and its entries bind 9 storage buffers, which the
device allows 8).`

The last workgroup of a dispatch holds the lanes past the trip count, and none of them returns
early (change 0096, Rule 8.22). A workgroup wholly past the trip count returns as one, and in the
workgroup that holds the last iteration a lane past it runs that iteration again with every write
masked, so every lane of the workgroup runs the same control flow: a workgroup whose idle lanes
returned before heavy loops hung the D3D12 device of `docs/hardware-notes.md` A1, and this form
completed there. Where the extra lane would read what another lane writes in the same dispatch (a
loop that reads back what it writes, one that loads a texel it stores, one that writes through an
argument that a function writes, a fused group with an edge), it skips the iteration under the same flag instead.
The results do not change: the masked lane writes nothing, a reduction takes the identity from it,
a push counts nothing for it, and the CPU tier runs the function as written.

**A nested loop runs inside each invocation.** The dispatch is the loop at the top level of the
body, and a loop nested in it runs whole inside each of its invocations. A grid written as two
loops, `out[y * w + x]` over `y` and then `x`, is one invocation per row, each running its row:
correct, and 1,024 invocations of 1,024 iterations each for a 1,024 by 1,024 grid. When each cell
should be its own invocation, write the grid as one flat loop and take the coordinates from the
index (issue #350):

```ts
"use typeshade";

export function shade(w: u32, h: u32, out: array<f32>) {
  for (let i: u32 = 0; i < w * h; i++) {
    const x = i % w;
    const y = i / w;
    out[i] = f32(x + y) / f32(w + h);
  }
}
```

A 3D grid flattens the same way, `x = i % w`, `y = (i / w) % h` and `z = i / (w * h)`.

**A reduction.** A variable a loop combines, `s += x`, `s *= x`, `s = min(s, x)` or `s = max(s, x)`
(and `& | ^` on integers), is folded in one order on every tier, the GPU's (Rule 7.2): each
iteration from the operator's identity, 256 at a time by the workgroup tree, then the partials the
same way until one is left, and the variable is combined with that last. On WebGPU that is the
loop's dispatch and one more per level of partials; the CPU tier and the oracle run the same tree,
so a sum is the same bits everywhere. It is not the order TypeScript adds in: an `f32` sum of many
values differs from the sequential reading in the last places, and the tree is the more accurate
of the two. A product with a matrix is not folded, since it depends on the order: a loop that writes
`v *= m`, `v = m * v` or `a = a * m` on an outer variable runs on the CPU, in the order of the
iterations (TS8070). A loop that multiplies an outer matrix by a number, `a *= x`, runs on the CPU
too: a kernel loop does not combine a matrix with `*` yet. `compile().determinism` lists each floating-point sum and product a kernel function
reduces as an `order` row (§38). An `f32` `min` or `max` starts from the largest finite `f32`, since WGSL lets a driver
assume no infinity. The function's `return` then runs on the CPU tier with what the GPU folded; a
`return` that reads an array's elements, and a statement a later loop replays that reads a
reduced variable, run the whole function on the CPU. A store after the loop, `sums[0] = s` in
`sumInto` above, puts the folded value into an array instead (change 0094). On WebGPU an entry of
one invocation runs the stores after the loop and its folds, in the same submission in a `fuse`
scope (§71), so a store into a `Buffer` stays on the device, and a function that stores its
result and returns nothing reads nothing back. The stored value has the bits the `return` would
have: the variable is combined with what the tree folded, as the tail on the CPU tier combines it.

**A scatter.** A loop that adds into an integer array at an index it computes, `bins[k] += 1`
(or `&= |= ^=`, `min`, `max`), may have two iterations land on one element. On WebGPU the array is
`array<atomic<u32>>` (or `i32`) in the generated module, the same bytes, and each such write is an
atomic, which is exact in any order for an integer; the caller's array comes back with the counts
added to what it held. A scatter with `*`, which no atomic does, an array one loop scatters into
and another writes in place or reads, and a scatter into anything but an element, run the function
on the CPU.

**The subgroup variant.** On a WebGPU device that has the `subgroups` feature, a loop that
reduces a `u32` or an `i32` with any operator, or an `f32` with `min` or `max`, and a map loop
that scatters into an integer array with a write a lane makes at most once (no `continue` in the
body, no write inside an inner loop), have a second text beside the function's own (change 0119,
Rule 11.23). In it a reduction folds each subgroup with the subgroup function of its operator
(`subgroupAdd`, `subgroupMin` and the rest, §77), lane 0 of each subgroup writes the fold to the
slot of its `subgroup_id`, and after one barrier lane 0 of the workgroup combines the
`num_subgroups` slots: one barrier in place of the tree's eight, in the loop's dispatch and in
each fold of partials. A scatter defers each write to the end of the iteration and then serves
the pending lanes' least key a turn: the lanes that hold it fold with the subgroup function, one
lane adds the fold with the atomic, until no lane is pending, so a subgroup whose keys agree
takes one atomic in place of one per lane. The bits are the tree's and the atomics', since the
operators give one value in every order; an `f32` sum or product, an emulated double, a loop
that continues and a write inside an inner loop stay on the tree and the per-lane atomics in
both texts. Nothing in the source names a subgroup. The runtime runs the text the device's probe
selected when the device opened (§69): `device.info.subgroups` says what the probe saw and
`device.statistics.variants` which text the last call of each function ran, `'subgroup'` or
`'tree'`; `createDevice({ subgroups: 'off' })` keeps every call on the tree, for a comparison
of the two texts on one device. The face carries the text as `wgslSubgroup` and marks each loop
it folds (`subgroupFold`). The scatter's entry turns WGSL's `subgroup_uniformity` rule off for
itself: its control flow is subgroup uniform by construction, since every lane of a subgroup
receives the same `subgroupAny`, and Tint does not read a subgroup function's result as uniform.

**An `f32` scatter.** An `f32` parameter array that a loop adds into with `+=` at an index it
computes, `g[idx[i]] += x[i]`, runs on the CPU tier, which the proof's GPU form refuses. The CPU
tier and the oracle add each iteration's contributions to one element in program order, then fold
the iterations' sums in the tree order of the reduction above, over the iterations in order. It is
not the sequential sum, and the determinism report lists it as an `order` row (§38). WebGPU and
WebGL2 do not lower it yet, so the compiler still reports `TS8070` for the loop.

**An array's methods.** The methods of §63 but `map` work on a kernel function's array (change
0079). Each is the loop it stands for, written into the function's body
where the call is, with the function handed over as the loop's body, so the proof reads it as it
reads the `for` loop:

```ts
"use typeshade";

export function stats(xs: array<f32>, out: array<f32>): f32 {
  xs.forEach((x, i) => {
    out[i] = x * 2.;
  });
  const s = xs.reduce((a, x) => a + x * x, 0.);
  return sqrt(s);
}
```

Both loops run on the GPU: the first writes `out` at `i`, and the second reduces into `s`, in the
tree order of a reduction (Rule 7.2). `some`, `every` and `includes` are an `|` and an `&` over
every element, and `findIndex`, `indexOf` and their `Last` forms a `min` or a `max` of the index,
which give the answer of the first element that decides. `fill(v)` writes each element at its
own index. A predicate that writes what it captures is refused there, since it runs for every
element where ECMAScript stops at the first that decides. A `reduce` whose function is
no reduction, `(a, x) => x - a`, runs on the CPU with `TS8070`. A function handed over ends in
its one `return`: one that returns from inside its body is refused, since it is written into
the loop.

**A push.** A loop appends to an array parameter with `out.push(v)` (change 0078), as a
statement, any number of times in an iteration and in any branch, with `v` of the array's
element type. The array starts empty in the function, or at its held length (below). The
elements land in the order a sequential run of the loop appends them, on every tier, and
`out.length` after the loop is the count appended:

```ts
"use typeshade";

export function strong(xs: array<f32>, t: f32, out: array<u32>): u32 {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i] > t) {
      out.push(i);
    }
  }
  return out.length;
}
```

```ts
const out = new Uint32Array(1024); // the capacity
const n = await strong(xs, 0.5, out); // out[0 .. n) hold the indices, in ascending order
```

The host array is the capacity. The call writes elements `0` to `min(n, capacity) - 1` and
leaves the rest as they were, and the count it returns may exceed the capacity, so a host that
sees `n > out.length` can call again with more room. An array the loop pushes onto is written in
no other way in that loop.

On WebGPU a loop that pushes runs in three dispatches: each iteration counts its pushes and stores
nothing, one workgroup scans the counts into offsets and the total, and each iteration runs again
and stores its pushes at its offset while that is inside the array. The call reads the total
back for `out.length`. The loop runs on the CPU tier, which gives the same elements and count,
when its counting step would change what it computes: it pushes onto two arrays, it also
reduces, scatters or stores into a texture, or it reads back an element it writes. The function
runs there too when a loop, or a statement before its last loop, reads `out.length`. WebGL2 runs
no loop that pushes and says so, and a `fuse` plan runs the call in a group of its own (§71).

Two loops may push onto one array: the second appends after the first, on every tier (change
0094). On WebGPU such an array has a length word, one `u32` that holds its length: the scan of
each loop starts its offsets at the word and writes the new length into it. A store after the
loops may read `out.length` too, `count[0] = list.length`, and on WebGPU the entry that stores
reads it from the word.

**A push after a held length.** A host may pass an array a loop pushes onto together with its
length, which a `Buffer<u32>` holds: `{ array, length, offset? }` (change 0094; change 0138,
Amendment A10, confirmation item 3). A call with a held length is a call on a resource (§64).
`array` is what the parameter takes otherwise. Element `offset` of `length`, 0 when you leave
`offset` out, is the array's length when the call runs. The pushes append after it, as
ECMAScript's `push` appends after an array's `length`, and the call leaves the new length in the
word, so a chain of calls keeps the count on the device:

```ts
import { createDevice } from 'typeshade/runtime';
import { strong } from './strong.shade.ts';

const dev = await createDevice({ prefer: ['webgpu', 'cpu'] });
const out = dev.array(1024, 'u32'); // the capacity
const count = dev.array(new Uint32Array([0])); // the length, held on the device
await dev.fuse(() => {
  void strong(xs, 0.5, { array: out, length: count }); // appends after count[0]
  void strong(ys, 0.5, { array: out, length: count }); // appends after the first call's pushes
});
const [n] = await count.read(); // the one read of the chain
```

The call writes the elements from the held length up to the capacity and leaves every other
element as it was. A length past the capacity is still counted, and the result of
`return out.length` is the new length. On WebGPU the call runs a second WGSL text, in which the scan
starts at the word and writes the new length into it; the word stays on the device, and a call
that returns nothing reads nothing back. The CPU tier reads the length from the `Buffer`'s host
copy and writes the new length there. In a `fuse` scope such a call is a group of its own, and a
later call that reads the word sees the new length (§71). The host view types the object on an
array a loop pushes onto, and nowhere else. These are the refusals, each a `TypeError` at the
call:

| Refused                                         | Wording                                                                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| the object on an array no loop pushes onto      | `keepAbove(): parameter "xs" is an array no loop pushes onto, so it takes no { array, length, offset? }. Pass the array itself.` |
| a `length` that is no `Buffer<u32>`             | `keepAbove(): "list.length" is a Buffer<u32> that holds the length of "list"; got a Uint32Array.`                       |
| a `Buffer` of another element                   | `keepAbove(): "list.length" is a Buffer<u32>; got a Buffer of a Float32Array.`                                         |
| an `offset` that is no whole number from 0      | `keepAbove(): "list.offset" counts elements of "list.length", so it is a whole number from 0; got -1.`                  |
| an `offset` past the array                      | `keepAbove(): "list.offset" is 2, and the length at it needs 3 elements; "list.length" holds 2.`                       |
| a `length` that is another argument             | `keepStore(): "list.length" is the same Buffer as parameter "count".`                                                  |
| a disposed `Buffer`                             | `keepAbove(): "list.length": this Buffer was disposed; make a new one with array().`                                |
| a scratch array of a `fuse` scope               | `keepAbove(): "list.length" is a scratch array of fuse(), which the host never reads. Make the length with array() or device.array().` |
| a `Buffer` of another owner                     | the owner refusal of §65 (`A device's arrays`), with `"list.length"` as the name                                         |

An object with another key is no held length: the call refuses it as a wrong array.

**A Map and a Set.** A kernel function may take ECMAScript's `Set<K>` or `Map<K, V>` as a
parameter, and its loops add to it (change 0080). §74 is the whole of it.

**Local build and device information.** `buildInfo`, `TypeShadeBuildInfo` and `DeviceInfo`
are exported from `typeshade` and `typeshade/runtime` (change 0083; Rules 11.8 and 11.11).
`buildInfo.version` is the package version. `buildInfo.revision` is an exact clean source
revision established during packaging, or `null` for modified, unknown or unstamped sources.
It is separate from the compiler that produced a manifest and the revision of a benchmark.

`dev.info` is a deeply frozen, JSON-serializable snapshot with `build`, `tier`, `webgpu` and
`webgl`. WebGPU reports nullable vendor, architecture, device, description and fallback fields,
with identity `provenance` of `'device'`, `'adapter'` or `'unavailable'`. It uses the actual
device's `adapterInfo` first, then its retained creation adapter. External devices with no
identity stay unavailable. Features and limits are the enabled device's, copied and frozen.
The runtime never requests an unrelated adapter to guess identity.

On WebGL2, `webgl` holds the actual context's masked vendor and renderer and nullable
`unmaskedVendor` and `unmaskedRenderer` from `WEBGL_debug_renderer_info`. Missing, empty or
failed getters produce `null`. A WebGPU snapshot has no WebGL section; a CPU snapshot has
neither GPU section. A host's optional WebGL probe remains a separate observation.

The snapshot remains readable after loss or disposal as historical metadata. It describes the
opened tier, not the effective tier of each call. `FuseReport.tier` keeps its aggregate meaning
(§71). Reading information performs no browser operation. No native handles, persistent device
ID, user agent, storage or automatic sending is added. The host controls inspection and consent.

**A `Buffer` of scalars** (change 0138, Amendments A10 and A11). `array(xs)`, from
`typeshade/runtime`, makes a `Buffer` of the scalars of a typed array: a `Buffer<f32>` of a
`Float32Array`, a `Buffer<i32>` of an `Int32Array`, a `Buffer<u32>` of a `Uint32Array` and a
`Buffer<f64>` of a `Float64Array`. An array of numbers, a `number[]`, makes a `Buffer<number>`,
whose element its first use fixes (change 0138, Amendment A12, decision 3; OD-7). It holds its own
copy. Inside a block of `device.use()` it makes that device's `Buffer`, as `device.array(xs)` does
(§64, the default device). `array()` takes an array and nothing else: a value the host keeps on
the device is `uniform(Class, init)`, and any other value is passed to the call as it is. An array
of structs is a `Buffer` only of an exported class, `array(Class, data)` or `zeros(Class, n)`
(§64); an array of plain objects is passed as plain data. Each refusal is a `TypeError` that says
what to write instead.

Every `Buffer` has the same members, a `Buffer` of scalars as a `Buffer` of structs (§64):
`length`, which counts elements, a vector being one; `read()`, which gives a new typed array of the
scalar, a vector's components one after another; `set(data)`, which replaces what it holds with
the numbers of `data`, a typed array or an array of numbers, and gives it their length;
`resize(n)`; `at(i)`, element `i`'s view, whose `get()` gives the number, or a vector's
components, and whose `set(v)` writes it; `needsUpdate`; and `dispose()`, also through `using`.
A kernel function takes a `Buffer` wherever it takes the array, an `array<vec3>` taking a
`Buffer<vec3>` and a `Buffer<f32>` whose length is a whole number of vectors (Rule 11.8). A call
that takes a `Buffer` is a call on a resource (§64): it is checked at the call, does not block,
and runs in the order calls were made. The first call on WebGPU uploads the `Buffer`; the calls
after bind the same buffer and read nothing back, and `await b.read()` waits for the calls made
before it. From a call that writes a `Buffer` until `read()` brings its values back, `set`,
`resize`, `needsUpdate` and the element view's `get` and `set` throw a `TypeError` that says to
await `read()` first. The `Buffer` is a buffer of the program runtime too, for a geometry's
vertices and indices (§69) and for a buffer binding. This version binds it to any buffer binding,
a uniform and a sized storage binding among them, where change 0138, Amendment A11, Q3 takes the
plain value: deviation D-l, recorded on #1257 and open. And `configure({ runtime: { device: device.native } })` puts the calls on that
device, so one `Buffer` serves both:

```ts
import { array } from 'typeshade/runtime';

const dev = array(new Float32Array(512 * 512));
render(k, 512, dev); // does not block, and returns nothing
const [sum] = await total(dev).read(); // a Buffer of one element, from the same buffer
const img = await dev.read(); // the one read of the chain's array
```

A kernel function that returns a value, called on a `Buffer`, returns its result at once as
`Buffer`s (change 0138, Amendment A10, Q-C): a `Buffer` of one element for a number or a vector, a
`Buffer` of `N` elements for an `array<T, N>` of them, and for a struct an object of them with the
struct's own fields, a nested struct an object of its own (Amendment A11, Q6). Another call takes
each as an argument: a number or a vector parameter takes a `Buffer` of one element, which the
call reads when it runs, with the values it holds at the call. This version fills a result from
the value the call gives on the host, so each result costs one read back in the order of calls,
and a later call on WebGPU uploads it; a device counts it among its allocations. A call on a
`Buffer` that writes a plain array waits, fills the array, and gives its result as plain data
(Amendment A11, Q7). On the CPU tier a `Buffer` of scalars is a
typed array it holds, and costs nothing. A `Buffer<u32>` can also hold the workgroup count of an
entry call, which a kernel or an entry wrote (§67, change 0075).

**The element of a `Buffer<number>`** (change 0138, Amendment A12, decision 3). The author writes a
number as a number, and the first use gives the `Buffer` the element it needs (OD-7). The places
that fix it, each with the element it fixes:

| Place | Element |
| --- | --- |
| an array with no size of numbers or vectors, of a kernel function, an entry or the program runtime | its scalar: `array<u32>` and `array<vec3<u32>>` give `u32` |
| a number or vector parameter | its scalar: an `f64` parameter gives `f64` |
| a matrix parameter, an `array<matCxR>` | `f32` |
| a held length, an indirect workgroup count, a geometry's indices | `u32` |
| a geometry's vertices | the scalar every vertex attribute has |

The use checks each number as a plain argument of the element is checked: `1.5` or `-1` for a
`u32` is a `TypeError` that names its index, and the call changes nothing. A use the call refuses
fixes nothing. Where nothing decides, the element is `f32`. A use fixes the element from the
numbers as given, so an `f64` place keeps their full precision (the owner's decision of
2026-11-11, recorded in Amendment A13). Before the first use, `read()` gives the numbers rounded to `f32` and `at(i).get()`
one of them, and `set(data)`, `resize(n)` and `at(i).set(x)` keep the element open. A use of
another element after the first is a `TypeError` at that call that names the element and the line
of the first use. A `Buffer` that `device.array()` hands out again is open again:

```ts
// shade: export function scan(xs: array<u32>): u32 { … }
//        export function blur(xs: array<f32>): f32 { … }
const xs = array([1, 2, 3]); // a Buffer<number> whose element is not fixed yet
const total = scan(xs); // the first use fixes u32
blur(xs); // TypeError: blur(): parameter "xs" takes a Buffer of f32; this Buffer's element is
//           u32, which its first use fixed at app.ts:3:15 (change 0138, Amendment A12, Q10). …
const ys = array([0.5, 2]); // no call takes ys: its element is f32
```

In the host view `array(xs: readonly number[])` returns `Buffer<number>`. It passes where a
`Buffer<f32>`, a `Buffer<i32>`, a `Buffer<u32>` or a `Buffer<f64>` is taken, since `number` is each of them to
TypeScript, and its `read()` is typed `Float32Array | Int32Array | Uint32Array | Float64Array`. The type does not
change after the first use: `tsc` cannot see a later use.

**Failed inputs** (change 0129). A generated kernel, compute or fragment call checks incoming contents after earlier queued calls settle and its arguments validate.
If an input it reads has failed, the call rejects with that same error before execution or uploads.
Every `Buffer` it would write retains that error, so the last output's `read()` reports the producer failure.
Independent calls continue. Fixed-capacity `.length` queries and unused parameters do not depend on contents.
Held lengths, device-held bounds and indirect counts do depend on contents.

A successful call proved to be write-only clears its destination errors, including a call that writes only part of an array or runs no iterations.
A read/write update cannot recover a failed input. A call on a `Buffer` is checked when it is made, so these rules hold for the calls made before the failure is known; a call made after it is refused at the call, until `set(data)` or `resize()` gives the `Buffer` new values and clears the error (change 0138, Amendment A10, Q-I; A7, decision b).
Unproved access remains a content dependency; inspecting a pushed array's logical count currently also treats that array as an input.
Older generated modules without sufficient access facts conservatively treat every `Buffer` as an input.
This policy covers generated host calls and their fuse plans. Sharing a handle with manually encoded runtime programs does not extend it to `Frame` submissions.

`array(length, element)` makes a zeroed `Buffer` of `length` numbers, `element` being `'f32'`,
`'i32'` or `'u32'`, with no element default. It holds no host copy and writes no byte to any queue
when it is made. On WebGPU a call that uses it makes a zeroed storage buffer, as WebGPU makes every
new buffer, and writes no byte; a call that writes it leaves the device copy the newer. `await
z.read()` returns a new array of zeros, with no host copy kept, when no call has written it and
`set()` has not run; otherwise it downloads the device buffer once. The length is a whole number
from 1 to 4294967295. Three refusals are `TypeError`s: a length that is not such a number, an
element that is not `'f32'`, `'i32'` or `'u32'`, and a first argument that is not a number when
there is an element. On WebGL2 the first call that uploads it uploads its zeroed host copy as any
`Buffer` of scalars does.

**A device's arrays.** `createDevice()`, from `typeshade/runtime` (§69), opens an owner of your
calls, and `dev.array(xs)` and `dev.array(length, element)` make the `Buffer`s above, owned by
it. `dev.release(b)` gives one back, and the next `array()` of the same element and length takes
it from the pool instead of making a new one, zeroed on the device for `array(length, element)`.
`poolBytes` bounds the pool, 64 MiB by default, and the oldest released array leaves first. A
call outside a scope selects the unique owner of its `Buffer`s and device-created textures
(change 0085). Plain host values select no owner; a call without an owned resource uses the default
owner. Mixing owners, including a default owner's `Buffer` with a device's, is a `TypeError`
naming both before execution. Inside `dev.fuse()` (§71), the scope fixes the owner to `dev`.
`dev.statistics` counts the arrays, their bytes, the allocations, the reuses, the uploads
and the reads:

```ts
import { createDevice } from 'typeshade/runtime';

const dev = await createDevice({ prefer: ['webgpu', 'cpu'], poolBytes: 64 * 1024 * 1024 });
const a = dev.array(new Float32Array(n));
const out = dev.array(n, 'f32');
relu(out, a); // selects dev; read() waits for this call
dev.release(a); // the next array(n, 'f32'), or array() of a Float32Array of n, takes it
const values = await out.read();
await dev.dispose();
```

```ts
const out = array(1_000_000, 'f32'); // no host copy, no upload
fill(out); // the call makes a zeroed device buffer and writes no byte
const y = await out.read(); // one download, the first copy of the array
```

**The facts a chain is fused from.** A chain of calls over `Buffer`s can run as one dispatch (§71), and the compiler records what that needs. By default, `typeshade()` and `hostFace()` generate the facts (§71). The generated module carries, for each loop of a kernel function that lowers and for each array the loop reaches by an element, whether the loop reads it, writes it or does both, and whether every access is at exactly `i`, as in `out[i]` and not in `out[i + 1]` or `t[i ^ 1]`. For the first access that is not, it carries your own words and its line, as `TS8070` gives them: `` `t[i - 1]` (line 9) ``. It also carries the arrays whose length the loop reads (`t.length`), whether the loop reduces, scatters or has a `continue` of its own, and the lowered module as portable IR. These are facts and refuse nothing: the proof accepts and refuses the loops it always did, and `TS8070` is as it was. `fuse: true` keeps this default; `fuse: false` omits the facts and portable IR. Ordinary-call input projection remains independent.

**The tiers.** A call runs on the first of WebGPU, WebGL2 and the CPU tier that can run it.
WebGL2 takes a function whose every loop writes one array of `f32`, `i32` or `u32` at exactly
`i` (`out[i] = …`) and whose scalars are numbers or vectors (Rule 11.8): each loop is
one fragment program, one pixel per iteration, reading the other arrays as data textures; a
`continue` leaves its element as it was. A reduction, a scatter, a struct array written, or a write
anywhere but `i` is not supported yet on the WebGL2 tier, and goes on to the CPU tier. `configure({ prefer: ['webgpu'] })` changes the order, and a list of one tier makes it required: a
call it cannot run on throws, naming why (`render(): no tier it may use can run it (webgpu: there
is no WebGPU device).`).

An eligible WebGL2 loop can read an array parameter's `.length`. The call supplies the checked
element count: a typed-array subview counts its own elements, and a flat vector array counts
vectors. An array read only for its length needs no element upload.

**Examples.** `loop-kernel` (the terrain above), `loop-reduction` (a sum, a mean and a variance, and
a histogram), `loop-struct-array` (the particle step over `array<Particle>`) and `loop-on-cpu` (one
refused loop per rule, each with its `TS8070`) are in `examples/`. `loop-fuse`, a chain of kernel calls
in one `fuse` scope, is a host example (§71).

**Emulated doubles.** A kernel function that takes an `f64` or an `array<f64>` runs on the GPU
like any other: each double is two `f32`s in the buffers (§39), the runtime splits and joins them
and binds the module's `_fp64` guard, and an `f64` reduction folds by the same 256-wide tree with
the emulation's own add, min and max. Its `min` and `max` start from the largest finite `f32`,
the emulation's range. The CPU tier computes each double as JavaScript does, so the two tiers
agree to the emulation's precision, about 2^-44, not bit for bit.

The WebGL2 tier runs a loop that computes with doubles too (Rule 11.8). It reads an `array<f64>`,
an array of double vectors and a struct that holds doubles from a data texture of their words. It
takes a parameter that is an `f64`, or a vector of them, as its high and its low word, and it binds
the guard on a texture unit of its own. A loop that writes an `array<f64>` is not supported yet on
the WebGL2 tier, and the call goes on to the CPU tier. So does a call that computes with doubles on
an Apple GPU, since the WebGL2 tier has the `'float'` flavor only (§39). A read of `.length` alone
uses the supplied element count.

**The flavor of the emulated double.** The owner of a call picks which lowering of `f64` it runs
(§39): `createDevice({ fp64Flavor })` for a device, which `dev.fp64Flavor` reports, and
`configure({ fp64Flavor })` for the default owner. Omission or `'auto'` selects from the actual
device, its retained creation adapter or the actual WebGL context, with a user-agent fallback.
It requests no unrelated adapter. Apple or Metal signals select `'integer'`; other GPU signals
select `'float'`, as does the CPU. Missing GPU signals retain the float fallback without proving
precision on unidentified hardware. `dev.fp64Flavor` reports the resolved flavor.
Explicit `'float'` and `'integer'` retain their meaning: `'float'` binds the `_fp64` guard,
and `'integer'` binds none. `configure({})` restores automatic selection for the default owner.
An invalid setting is a `TypeError`:
`createDevice({ fp64Flavor }): "fast" is not a flavor setting of the emulated double; the choices are 'auto', 'float' and 'integer'.`
A module that emulates no `f64` is unchanged by the option, and so are the WebGL2 and CPU tiers.

```ts
import { createDevice } from 'typeshade/runtime';

const dev = await createDevice({ prefer: ['webgpu', 'cpu'] });
dev.fp64Flavor; // 'integer' on an Apple GPU, 'float' elsewhere
```

Low-level `emitModule()` and fixed shader text still need an explicit flavor when appropriate.
The exported `recommendFp64Flavor(signals)` helper remains available for those paths and controlled overrides.
`DeviceOptions` rejects combinations of `prefer` and `device` in TypeScript and at runtime.
It is now a union: compose custom host options with `DeviceOptions & { label?: string }`.
An interface that extended the previous `DeviceOptions` interface must migrate to that intersection.
`createDevice()` refuses a key that `DeviceOptions` does not take, one that holds `undefined` among
them, so take the host's own keys off before the call. A misspelled key is a `TypeError`:
`createDevice() sets preffer, which DeviceOptions does not take; DeviceOptions takes the keys limits, features, poolBytes, fp64Flavor, subgroups, timeBudgetMs, programs, console, consoleBytes, emit, prefer and device.`

`configure()`, `device.load()` and `device.fuse()` refuse a key that they do not take in the same way,
one that holds `undefined` among them (OD-13). A refused `configure()` changes nothing. `load()`
refuses on every tier. `fuse()` checks its second argument and `chunk`, and rejects its promise
before the body runs:

- `configure() sets perfer, which the options object does not take; the options object takes the keys prefer, runtime, limits, features and fp64Flavor.`
- `device.load() sets consle, which LoadOptions does not take; LoadOptions takes the key console.`
- `device.load(): the second argument takes an object, { console }.`, for `null`, `true` and every other value that is neither an object nor `undefined`
- `Device #1.fuse() sets chunck, which the options object does not take; the options object takes the key chunk.`
- `Device #1.fuse() sets chunk.unit, which chunk does not take; chunk takes the keys key and units.`

**A long kernel in chunks.** A GPU watchdog resets a device whose one submission runs too long:
Windows after about two seconds, iOS Safari with no reason. A kernel that iterates inside one
dispatch (solver sweeps, RANSAC trials) can run that long. Cut its loop yourself: the kernel runs
the number of iterations it is given, and keeps its state in a `Buffer` between calls. The
device then sizes each chunk under its time budget (Rule 11.8, change 0074):

- `createDevice({ timeBudgetMs })` sets the time one chunk may take, beside `poolBytes` and
  `fp64Flavor`. It is 250 ms by default, and `dev.timeBudgetMs` reports it. A value that is not
  a finite number from 1 to 60000 is a `RangeError`:
  `createDevice(): timeBudgetMs takes a finite number of milliseconds from 1 to 60000.`
- `dev.chunkSize(key, max, min = 1)` gives the units of the next chunk of `key`. The first chunk
  is `min`, capped at `max`, and teaches the rate. After it, a chunk is what fits eight tenths of
  the budget at the learned rate, at most four times the last chunk, at least `min`, and never more
  than `max`. On the CPU tier, which has no watchdog, it is `max`.
- `dev.fuse(body, { chunk: { key, units } })` runs the chunk alone, fenced and timed (§71), and
  the device learns the rate of `key` from it. `dev.chunkRates` holds what it measured.

```ts
import { createDevice } from 'typeshade/runtime';
import { relax } from './solver.shade.ts';

const dev = await createDevice({ prefer: ['webgpu', 'cpu'], timeBudgetMs: 250 });
const x = dev.array(start); // the state stays on the device between chunks
for (let swept = 0; swept < 160; ) {
  const sweeps = dev.chunkSize('relax', 160 - swept);
  await dev.fuse(
    () => {
      relax(x, sweeps); // runs `sweeps` sweeps
    },
    { chunk: { key: 'relax', units: sweeps } },
  );
  swept += sweeps;
}
dev.chunkRates.relax; // { msPerUnit, chunks, longestMs, lastUnits }
```

The default owner, `configure()` and `fuse()`, has no budget. Which loop to cut, and where its
state lives, stays yours: the compiler does not cut a loop.

**A texture parameter** (change 0077) is the caller's texture, passed by reference with no
qualifier, as an array parameter is (change 0142). A `texture_2d<f32>` is read with `textureLoad`; a 2D storage texture is stored into with
`textureStore` at `vec2u(i % W, i / W)`, the one coordinate the proof accepts, and loaded only at
the texel the iteration stores:

```ts
"use typeshade";

export function invert(
  src: texture_2d<f32>,
  dst: texture_storage_2d<"rgba8unorm", "write">,
  w: u32,
  h: u32,
) {
  for (let i: u32 = 0; i < w * h; i++) {
    const c = textureLoad(src, vec2u(i % w, i / w), 0);
    textureStore(dst, vec2u(i % w, i / w), vec4(1.0 - c.rgb, c.a));
  }
}
```

```ts
const device = await createDevice({ prefer: ['webgpu'] });
const dst = device.texture({ size: [w, h], format: 'rgba8unorm', storage: true });
await invert(image, dst, w, h); // image: an ImageBitmap, ImageData, canvas or Texture
const bytes = await dst.read();
```

| Parameter                  | Host value                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `texture_2d<f32>`          | an `ImageBitmap`, `ImageData`, `HTMLImageElement`, `HTMLCanvasElement`, `HTMLVideoElement`, `OffscreenCanvas` or a `Texture` |
| `texture_storage_2d<F, A>` | a `Texture` of format `F` a device made with `storage: true`                                            |

A device's texture belongs to that device. An ordinary call selects that owner, and refuses a
resource of another owner before execution. Before anything runs the call checks each texture a loop
stores into: `W` is at most its width and the last iteration's row is inside its height
(`invert(): parameter "dst" is a 4x3 texture, and loop 1 stores it 4 texels to a row at
iterations 0 to 15, which reach row 3.`). What the call computes before a loop, its bounds and its
result may not read a texture, or the function runs on the CPU and says so.

**Where it runs.** A texture call runs on WebGPU, and on the CPU tier where there is none. The
CPU tier holds the texture in memory of its own: `device.texture()` on a device of the CPU tier
makes the tier's own texture (change 0174): `rgba8unorm`, `bgra8unorm`, `rgba8uint`, `r32float`, `rg32float`, `rgba32float`, `r32uint`, `rgba32uint`, `r32sint` and `rgba32sint` serve a kernel call and a frame; `rgba8snorm`, `rgba8sint`, `rgba16uint`, `rgba16sint`, `rg32uint` and `rg32sint` stay textures of kernel calls; `r8unorm`, `rg8unorm`, `rgba16float` and the depth formats (`depth16unorm`, `depth24plus`, `depth32float`, `depth24plus-stencil8`, `depth32float-stencil8`) are textures of frames, which a kernel call refuses; and an
`ImageData` is copied into one. It reads no WebGPU texture, canvas or bitmap, and a call given one
where WebGPU is missing fails with each tier's reason. A store there converts as WebGPU does for
the format; a load outside the texture reads the nearest texel inside, and a store outside is
dropped (§33). A `fuse` plan runs a texture call in a group of its own (§71).

**Not yet.** WebGL2 binds no texture parameter in this version, and says so in the reason of a
call no other tier runs.

## 67. Calling an entry point from host code

A host file calls a module's compute entry through the same import (§64), and the entry runs
on the GPU. `entry(bindings, workgroups)` dispatches it as written over `workgroups` workgroups
on WebGPU, and reads every storage binding it writes back into the caller's value, or leaves it
on the device in a `Buffer` (Rules 8.24 and 11.8).
A full-screen fragment entry draws into a canvas the same way, as `entry(target, bindings)`
(below). When it reaches no host-supplied binding, `entry(target)` is sufficient.

Inside the body of a `fuse` scope (§71) an entry call is recorded and runs in the scope's plan. It
forms a group of its own: no kernel call joins it, and it joins none. Its storage arrays with no
size are `Buffer`s of scalars, and it writes no host value, and it runs in the order of the plan. An entry that reaches a `workgroupBarrier()` needs a GPU tier in a scope too, as it does
outside one: on a host with no WebGPU device and no WebGL2 context, the plan is refused with a
`TypeError` that names the barrier.

```ts
"use typeshade";

const WIDTH: override<u32> = 64;
const GAIN: override<f32> = 1.;

declare const k: uniform<f32>;
declare const xs: storage<array<f32>>;
declare const ys: storage<array<f32>, "read_write">;

@compute([WIDTH])
export function scale(gid: builtin<"global_invocation_id">) {
  if (gid.x >= xs.length) {
    return;
  }
  ys[gid.x] = xs[gid.x] * k * GAIN;
}
```

```ts
import { scale } from './kernels.shade.ts';

const xs = Float32Array.from({ length: 256 }, (_, i) => i);
const ys = new Float32Array(256);
await scale({ k: 2.5, xs, ys }, 4); // four workgroups of 64; ys is filled in place
```

**Override constants** (change 0084). The optional third argument selects the module's
`override` declarations, by their authored names:

```ts
// The module above also declares GAIN. WIDTH keeps its default of 64 here.
await scale({ k: 2.5, xs, ys }, Math.ceil(xs.length / 64), {
  constants: { GAIN: 0.5 },
});

import { createDevice } from 'typeshade/runtime';

const device = await createDevice();
try {
  const width = device.tier === 'webgl2' ? 64 : 32;
  const input = device.array(xs);
  const output = device.array(xs.length, 'f32');
  const report = await device.fuse(() => {
    scale({ k: 2.5, xs: input, ys: output }, Math.ceil(xs.length / width), {
      constants: { WIDTH: width },
    });
  });
  // WebGPU: report.groups[0].workgroupShapes is [[32, 1, 1]].
  // The plan has one dispatch and one submission. This readback follows it.
  const values = await output.read();
} finally {
  await device.dispose();
}
```

The entry above declares `WIDTH: override<u32>` and uses it in `@compute([WIDTH])`.
Omitted constants use their authored defaults. Names, types and ranges follow
`program.compute(entry, { constants })` (§69): an unknown name, a value outside its type,
a zero workgroup extent or a zero symbolic array length is refused. Options and constants are
copied when the call is made, so later host edits do not change a recorded call. Supplying a
name to a module with no overrides reports that it declares none.

The values select the resolved workgroup shape, workgroup-array lengths, generated CPU constants
and invocation builtins. They do not change `workgroups`: the caller supplies the number or
indirect count for the selected shape. Device workgroup dimensions, invocation count and
workgroup-storage limits are checked before uploads. A specialized CPU call uses WebGPU's
portable minimum limits to bound its workgroup allocations. A barrier still has no CPU tier.

Pipelines are cached per device, entry, normalized constants and the owner's fp64 flavor.
Object-key order and equivalent boolean spellings reuse the same specialization. An entry call
in a plan remains its own group, shares the plan's existing submission, and reports its selected
`workgroupShapes` (§71). Selection adds no readback or fence. WebGL2 pins ordinary override values
in its prebuilt program, but supports only the declared default workgroup shape and workgroup-array
lengths. It refuses other shapes or lengths clearly; it does not silently use their defaults.
Existing two-argument calls retain their defaults.

`examples/hosts/host-compute/host.ts` contains the complete default, direct-specialized and
device-plan runs. Its 259-element input checks the last partly occupied workgroup against a
plain JavaScript reference on WebGPU, WebGL2 and the CPU tier. Use a small set of measured
workgroup variants: every distinct normalized constants record can require another pipeline.
The runtime validates a selected size; it does not tune it for the input or the GPU.

**The bindings object** has one property for each binding the entry reaches through its calls,
and no other, so a missing or misspelled binding is a type error at the host's line. Each takes
the binding's host value (Rule 8.21):

| Binding                                         | Host value                                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `uniform<T>`, a sized `storage<T>`              | `T`'s host value (§64); for a `uniform<T>` of an exported class, also a `Uniform<T>` (§64)   |
| `storage<array<T>>` of a scalar or a vector     | `Float32Array`, `Int32Array` or `Uint32Array`, the components one after another             |
| the same of an `f64` or a `vecNf64`             | `Float64Array`, which the runtime splits into the two `f32`s the GPU holds                   |
| `storage<array<S>>` of a struct                 | an array of objects, or for an exported class a `Buffer<S>` (§64)                            |
| an atomic, `storage<array<atomic<u32>>>`        | its integer's value, or `Uint32Array` / `Int32Array` for an array                            |
| a written `storage<T>` whose `T` is one scalar  | a typed array of length one, which the call writes back                                     |
| `texture_2d<f32>`                               | an image source: `ImageBitmap`, `ImageData`, `HTMLImageElement`, `HTMLCanvasElement`, `HTMLVideoElement` or `OffscreenCanvas`, uploaded at each call, or a device's `Texture` (§69), bound as it is |
| `sampler`                                       | `{ filter?: 'nearest' \| 'linear', address?: 'clamp' \| 'repeat' \| 'mirror' }`, or nothing for linear and clamp |

The call packs each value by the layout the WGSL gives it, padding a `vec3` element to its
16-byte stride, and refuses one that does not fit with a `TypeError` naming the entry, the
binding and its type (`scale(): binding "xs" (array<f32>): got an array of length 2, not a
Float32Array.`). When the promise resolves, every storage binding the entry wrote holds what the
GPU left in it: a typed array element by element, an array of structs object by object.

**`Buffer` bindings** (Rule 11.8, §65). A `storage<array<T>>` with no size of scalars or vectors
may be a `Buffer` of the scalars, as a kernel function takes it (change 0138, Amendment A10, Q-I).
On WebGPU it is bound as the buffer it already has on the device, and nothing is read back until
`await b.read()`. So the output of one call can be the input of the next without leaving the GPU.
A call that takes one is a call on a resource (§64): it does not block, and returns nothing; one
that writes a plain array waits (Amendment A11, Q7):

```ts
import { array } from 'typeshade/runtime';
import { scale, blockSum } from './kernels.shade.ts';

const xs = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i));
const ys = array(new Float32Array(256));
const sums = array(new Float32Array(4));
scale({ k: 2.5, xs, ys }, 4); // does not block
blockSum({ xs: ys, sums, scratch: array(new Float32Array(256)) }, 4); // reads scale's output
const out = await sums.read(); // the one wait
```

A `Buffer` of scalars where the binding has a size, or is not a storage array, is a `TypeError`,
and so is one `Buffer` passed as two bindings of one call. Entry calls and kernel calls run one
after another in the order they were made, so an entry and a kernel function can share a `Buffer`.
The failed-input policy of §65 applies before the entry executes, including after override specialization.
Its content-reading bindings are checked in declaration order, followed by an indirect count; write-only bindings can recover. Outside today's `fuse()`, a write-only binding recovers a failed `Buffer` only when the call was queued before the failure was known (change 0138, Amendment A12, D-n).

**Resources as bindings** (change 0138, R2; Rules 8.21 and 8.24). A `uniform<T>` of a class the
module exports may be a `Uniform<T>`, and a `storage<array<T>>` of one a `Buffer<T>`, an exported
binding among them. A call that takes one returns nothing and does not block, as a kernel call on
a resource does (§64). A `Buffer` the entry writes keeps its values on the device until
`await buffer.read()`. Entry calls and kernel calls run in the order they were made, so a call
reads what an earlier call wrote:

```ts
import { all, camera, step } from './scene.shade.ts'; // step reaches camera and all

all.resize(1024);
camera.set({ time: now / 1000 });
step({ camera, all }, [1024 / 64]); // returns nothing
step({ camera, all }, [1024 / 64]); // reads what the first call wrote
const out = await all.read(); // the one wait
```

The window, the refusals and a failed call are those of §64. A storage binding of a stated size
refuses a `Buffer` with a `TypeError` (deferred question 5 of change 0138).

**The workgroup count** is `n` or `[x, y, z]`, passed to `dispatchWorkgroups` as written. The
view's comment on the entry gives its default `@workgroup_size`; selected constants above determine
the shape when supplied. The host divides by that shape, and the entry
checks its own bound, as WGSL runs it. Nothing is added to the WGSL the author wrote.

**A count a call wrote** (change 0075). The count may also be `{ indirect, offset? }`: the three
counts x, y and z at element `offset` of a `Buffer<u32>`. The offset is a whole number
of elements, 0 when left out. An earlier call writes the counts, and the call reads them when it
runs, so the host submits the next call with no read between:

```ts
"use typeshade";

declare const groups: uniform<u32>;
declare const counts: storage<array<u32>, "read_write">;
declare const marks: storage<array<u32>, "read_write">;

@compute([1])
export function planGroups() {
  counts[3] = groups;
  counts[4] = 1;
  counts[5] = 1;
}

@compute([8])
export function markGroups(
  gid: builtin<"global_invocation_id">,
  nw: builtin<"num_workgroups">,
) {
  if (gid.x < marks.length) {
    marks[gid.x] = nw.x * 1000 + gid.x;
  }
}
```

```ts
import { array } from 'typeshade/runtime';
import { planGroups, markGroups } from './kernels.shade.ts';

const counts = array(new Uint32Array(6)); // planGroups writes [x, y, z] at element 3
const marks = array(new Uint32Array(64));
planGroups({ groups: 5, counts }, 1); // does not block
markGroups({ marks }, { indirect: counts, offset: 3 }); // five workgroups, read by the GPU
const out = await marks.read(); // the one read
```

On WebGPU the call records `dispatchWorkgroupsIndirect` with the array's device buffer at four
times the offset, and reads nothing back. Every buffer of a `Buffer` of scalars has the usage
`INDIRECT` for this. The CPU tier and WebGL2 read the three counts from the host copy, brought up to date, when
the call runs, and run that grid. A count with a 0 in it runs no workgroup. A count greater than
the device's `maxComputeWorkgroupsPerDimension` (65535 when there is no device) runs nothing on
every tier, as WebGPU's queue runs nothing for it, and no tier throws for it.

The view types the argument as `number | readonly [number, number?, number?] | { readonly
indirect: Buffer<u32>; readonly offset?: number }`. The call refuses an indirect count before
anything runs, with a `TypeError` that names `workgroups.indirect` or `workgroups.offset`:

- `indirect` is not a `Buffer<u32>`;
- `offset` is not a whole number from 0, or the three counts from it run past the array (the
  message gives both numbers);
- the `Buffer` conflicts with another binding's owner or the scope's owner (§65), is a scratch array of a `fuse` scope (§71), or
  disposed;
- the `Buffer` is also a binding that the entry writes or binds `read_write`. WebGPU refuses a
  buffer that one dispatch reads its counts from and writes. A binding that the entry only reads
  may be the same array.

An object with another key, or with no `indirect`, is refused as a wrong count is. The program
runtime's `dispatch` (§69) takes no indirect count yet (#540).

**Where it runs.** On WebGPU where there is a device: the device
`configure({ runtime: { device } })` names (§69), or else one the call requests on first use, with the limits
and features `configure({ limits, features })` names; `callDevice()` reports that device's limits
and features (change 0051). Every later call shares it. Where there is none but there is a WebGL2
context, it runs on WebGL2 (change 0054): the entry runs as a pass
program, its storage and workgroup memory as textures of 32-bit words, a pass at a time, with its
barriers and atomic operations giving the results WGSL defines (§23, §25). Its storage bindings
are uploaded and the written ones read back, as on WebGPU; a `Buffer` is the array it holds, as
on the CPU tier. Where there is neither, as in Node or a test runner, it runs on the CPU tier: the
generated code (§64), every invocation of every workgroup in turn, `z`, then `y`, then `x`, with
the workgroup memory zeroed per workgroup, as the interpreter's own dispatch runs it.
An entry that reaches a barrier needs a GPU tier, WebGPU or WebGL2; without one the call is
refused, naming the barrier and its line. One that reads a texture needs a GPU tier: the CPU tier
cannot read it. On WebGL2 the pass program reads it as a `sampler2D`, the image uploaded at each
call as `RGBA8` with the filter and address of the sampler its calls pass it; a WebGPU device's
`Texture` is WebGPU's, and the WebGL2 tier refuses it with a `TypeError` that says so. A storage
texture has no host value yet (#204). `configure({ prefer })` (§65) orders and
restricts the three tiers as it does a kernel call's, and a list that leaves no tier that can run
the entry throws, naming why.

### Drawing a fragment entry

A fragment entry that reads no builtin but `position` and `front_facing`, and writes one
`vec4` at location 0 (as its result, or as a struct of that one field), draws one frame into a
canvas with a full-screen triangle the runtime supplies:

```ts
import { fs } from './plasma.shade.ts';

const canvas = document.querySelector('canvas')!;
const frame = (t: number) => {
  fs(canvas, { frame: { time: t / 1000, scale: 0.02 } }); // queued; nothing is read back
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
```

- **`target`** is an `HTMLCanvasElement` or an `OffscreenCanvas`, and the frame fills its
  `width` by `height`. `position` is the pixel's centre, `(x + 0.5, y + 0.5)`, with row 0 at the
  top, on every tier.
- **`bindings`** is the object above. Under Rule 8.24, it is optional exactly when this entry reaches no
  host-supplied binding, including through its helpers. In that case `entry(target)`,
  `entry(target, undefined)` and `entry(target, {})` draw the same frame; the view uses
  `bindings?: {}`. An unused declaration does not make the argument required. The runtime's
  `_fp64` guard does not count, by its ownership metadata; an authored binding named `_fp64`
  or `_console` still counts. Console recording alone adds no host binding. Otherwise the
  existing required object type remains. Sampler-property defaults do not make the whole
  argument optional. Explicit objects retain validation; null, arrays, primitives and unknown
  keys remain errors, even where TypeScript's existing `{}` type accepts a value. Compute's
  leading bindings argument remains required, including `entry({}, workgroups)`.
- **The owner** is the unique owner of the bindings' `Buffer`s and device-created textures
  (§65). A call with no owned resource uses the default owner. Mixing owners is refused before drawing.
- **The result** is a promise that resolves when the frame is submitted, not when the GPU has
  drawn it. A frame loop may drop it. Draws made before the device exists run in order once it
  does, each with the values it was called with.
- **A `Buffer` of scalars** (Rule 11.8) may stand for a storage array with no size, as it does for a
  compute entry. A draw that reads one runs among the kernel and entry calls, in the order they
  were made: it draws what the calls before it wrote, and a call made after it writes after the
  draw. On WebGPU the handle is bound as the buffer it already has, and nothing is read back; the
  CPU tier reads the handle's copy, brought up to date first. So a kernel function can compute
  an array that a draw shows every frame without leaving the GPU.
  A failed content input rejects the draw before canvas preparation or painting, preserving its previous image (change 0129).
- **Where it draws.** An inferred device owner's tier policy applies. Without a device-owned
  resource, the order remains WebGPU, then WebGL2 (the entry's GLSL ES 3.00 program, drawn into a
  framebuffer and copied upside down so row 0 is the top, as WGSL counts it), then the CPU tier,
  pixel by pixel into an `ImageData`. A canvas keeps the first kind of context it hands out, so
  the first draw into a canvas decides its tier and every later draw uses it; a canvas whose
  `webgl2` or `2d` context the host made first draws on that tier. The frame is opaque on every
  tier: the alpha a shader writes is not composited, and a discarded pixel is opaque black.
  A later owner must allow that tier. Switching owners on a WebGPU canvas reconfigures its context
  and rebuilds device-specific drawing resources.
- **When a tier cannot draw it.** The WebGL2 tier does not support a storage binding in a draw
  yet (OD-11), so an entry that reads a storage buffer draws on WebGPU or the CPU. A scalar,
  vector or supported matrix uniform, a double or a vector of them, and a sized list of vectors,
  matrices or structs use a private WebGL2 block;
  the host still supplies the same number or tuple. Two-row uniform matrices remain refused,
  and a list of lists or another GLSL backend shortfall leaves the WebGL2 tier out. A texture has no CPU tier.
  When the canvas's tier cannot draw the entry,
  the draw is refused with a `TypeError` that names why.

### `console.*` from an entry

In `vite dev`, the plugin compiles each module with the console recorded (§66), and in a
production build too with `typeshade({ console: 'always' })` (§64): each `console.*` call a
compute or fragment entry reaches is written into the `_console` buffer on the GPU. The runtime binds a fresh buffer for each dispatch and each draw, reads it back once
the GPU has run it, and prints the events to the page's console in the order the CPU tier prints
them: by invocation, `z`, then `y`, then `x`, and in program order within one. Each line starts
with its tier, its file and line, and its invocation (§66). A call's promise resolves after its
events are printed; a draw's frame is submitted first, and its events follow. Calls that do not
fit the buffer are counted in one warning. A production build records nothing unless the plugin
says `'always'`, `'never'` records nothing in `vite dev` either, and the WebGL2 tier records
nothing (Rule 10.5). The CPU tier prints each call as it runs, with the same prefix.

**Emulated doubles.** An `f64` binding takes a `number`, a `vecNf64` a tuple, and an array of
either a `Float64Array`. The WGSL and the GLSL hold each double as two `f32`s, `hi` and `lo`
(§39), and the runtime splits the caller's doubles into them and joins them back, so a result
keeps the emulation's precision, about 2^-44 relative, where an `f32` would round at the seventh
digit. The `'float'` lowering reads the `_fp64` guard; the runtime binds it, and the host never
passes it. The `'integer'` lowering binds no guard. The owner selects the lowering automatically
or through an explicit override (§65). The CPU tier computes each `f64` as a JavaScript double.

**Not yet.** A storage texture, a depth texture, a texture of another dimension and a matrix of
`f64` keep the entry `never` in the view, with the reason, as do a vertex entry and a fragment
entry that reads what a vertex entry writes (#204, the rendering design, adds a mesh).
`configure` orders a default-owner compute entry's and kernel function's tiers; an unowned draw
retains the drawing order above.

An entry of a module in which a function uses a function or a global that the host's shader text
supplies (§79) is not supported yet through an import. The call is refused on each tier, before any
shader module is made: `"scene.shade.ts" needs hostProject and u_gain, which the host's shader
text supplies. typeshade/runtime does not take host shader text yet: join the text of
emitGlslFragment() or compile() with yours in the build.` A plain call and a draw return a promise
that rejects with it. A compute call that binds a `Buffer` or a `Uniform`, and any call inside a
`fuse` body, throws it, so the `fuse` scope rejects and runs none of its calls. The import does not
throw.

## 68. Importing another shader module

A `"use typeshade"` file also imports the value of a constant of a plain TypeScript file (below,
change 0208). A `"use typeshade"` file imports what another one exports (Rule 3.9, change 0022), a file of its
own project by a relative path or one a package publishes by the package's name (change 0024).
The file a compile starts from and every shader file it imports, directly or through another, are
one program, which emits one WGSL module, one pair of GLSL ES 3.00 stages and one CPU module.

```ts
// noise.shade.ts
"use typeshade";

function hash32(x: u32): u32 {
  const a = (x ^ (x >> 16)) * 0x85ebca77;
  const b = (a ^ (a >> 13)) * 0xc2b2ae3d;
  return b ^ (b >> 16);
}

function hash(p: vec2): f32 {
  const h = hash32(u32(i32(p.x)) ^ hash32(u32(i32(p.y))));
  return f32(h >> 8) * 5.9604644775390625e-8;
}

export function noise(p: vec2): f32 {
  const i = floor(p);
  const f = fract(p);
  const u: vec2 = f * f * (vec2(3.) - f * 2.);
  return mix(
    mix(hash(i), hash(i + vec2(1., 0.)), u.x),
    mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x),
    u.y,
  );
}

export function fbm(p: vec2): f32 {
  return noise(p) * 0.5 + noise(p * 2.02) * 0.25 + noise(p * 4.08) * 0.125;
}

// clouds.shade.ts
"use typeshade";
import { fbm } from "./noise.shade.ts";

interface VsOut {
  pos: builtin<"position">;
  uv: vec2;
}

@vertex
export function vs(vi: builtin<"vertex_index">): VsOut {
  const x = f32(vi & 1) * 4. - 1.;
  const y = f32(vi >> 1) * 4. - 1.;
  return { pos: vec4(x, y, 0., 1.), uv: vec2(x * 0.5 + 0.5, y * 0.5 + 0.5) };
}

@fragment
export function fs(vo: VsOut): vec4 {
  return vec4(vec3(fbm(vo.uv * 6.)), 1.);
}
```

`clouds.shade.ts` emits `vs`, `fs` and the four functions of `noise.shade.ts` that `fs` reaches.

**What a file may import.** Every declaration a file can make at the top level can be exported
and imported: a function, generic ones and ones that take a function included; a class, an
interface or a type alias; an `enum`; a module constant; an override; a binding; a module
variable; a `namespace`. The forms are `import { a, b as c } from "./x.shade.ts"`, `import type`
and an inline `type`, `import * as x from "./x.shade.ts"` read one name at a time (`x.fbm(p)`,
`x.Light` as a type), and the re-exports `export { a } from`, `export { a as b } from` and
`export * from`.

**The specifier.** A relative one (`./`, `../`) resolves against the importing file:
`./noise.shade.ts` as written, `./noise.shade.js` and `./noise.shade.mjs` as `.ts`, and `.ts` <!-- doc-refs: skip — specifiers an importing file writes, not paths of this tree -->
appended to any other path, so `./noise.shade` names `noise.shade.ts`. Any other names a package,
`name` or `@scope/name`, then an optional subpath: `shade-noise`, `shade-noise/hash`. The package is
the first `node_modules/<name>/package.json` found from the importing file's directory up, a
directory named `node_modules` skipped, the order Node and TypeScript search in.

- With `exports`, the subpath (`.` for the name alone) is looked up in it as Node looks it up: a
  string target, a map of subpaths with single-`*` patterns (the most specific first), an array's
  first valid target, and `null` blocking a path. At each map of conditions the conditions
  `typeshade`, `import` and `default` are tried in that order, wherever the package wrote them. A
  target is a file inside the package: it begins with `./`, and no segment of it is empty, `.`,
  `..` or `node_modules`.
- Without `exports`, a subpath names a file of the package by the rule for a relative specifier,
  so `shade-noise/noise.shade.js` reads `noise.shade.ts`. The name alone names nothing. <!-- doc-refs: skip — files of an example package, not paths of this tree -->
- A package's own imports resolve by the same rule: a relative one against the package's file, a
  package it depends on from that file's directory up.

The language service resolves an import by the same rule, `resolveSpecifier` in
`src/compiler/ts/specifier.ts`. A file is a shader module by its directive (Rule 3.1), not by its
name; `*.shade.ts` stays the name a host imports (Rule 3.8).

**A constant of a plain TypeScript file** (Rule 3.9, change 0208). A plain file is one that does
not begin with `"use typeshade"`. The shader takes the value that the constant has in TypeScript,
and reads it as if the author had written that value there.

```ts
// layout.ts, plain TypeScript that host code also uses
export const LAYOUT = { shift: 8, mask: (1 << 8) - 1 } as const;
```

<!-- doc-snippets: skip — it imports layout.ts, the plain file of the block above -->
```ts
"use typeshade";
import { LAYOUT } from "./layout";

export function plane(id: u32): u32 {
  return (id >> LAYOUT.shift) & LAYOUT.mask;
}
```

`plane` means `(id >> 8) & 255`. The compiler computes the value from the declaration and never
runs the file. It computes as ECMAScript does, with the names of the plain file: `Math.round(2.5)`
is 3, and a `Math` or a `round` that the file declares or imports is that one. A value comes from
literals, operators, `?:`, array and object literals, destructuring, a spread of a constant, enum
members, `Math` (not `Math.random`) and other constants, through imports and re-exports between
plain files. What else the file holds is not checked and is not in the program.

- A whole number is an integer-written literal and any other number a float-written one, at each
  use. `true` and `false` are themselves.
- A numeric enum member is also an array size, `array<f32, Mode.Count>`.
- A name that the file declares in any way hides the global one: a `var` hoisted from a block or a
  `for` head and an `import =` alias too. `Math` is refused where a plain file in the program may
  change it: it writes `Math` or a member, or passes `Math` on as a value.
- A member that no source states needs a run: a name that a module namespace does not visibly
  export (a CommonJS file, `export =`), or a property of a number, a list or an enum. An absent
  field of an object literal and an index past the end of a list are `undefined`.
- A plain file that re-exports a CommonJS file with `export *` gives only the names that it exports
  itself. The names of the CommonJS file are not known, and one of them can hide another.
- A name that a plain file exports only as a type does not export a constant of that name.
- The editor does not report the `undefined` of an optional field, such as
  `{ size?: number }`, where the compiler takes the value.
- Where the plain file declares a type for the object, that type must fit the parameter, as
  TypeScript says.
- The editor may still report a type error for an object that holds a list where the object is not
  a direct argument, as in `return P`, `const c: S = P` or `h({ s: P })`. Write its fields there:
  `{ xs: array<u32, 2>(P.xs[0], P.xs[1]), n: P.n }`.
- An import that a plain file uses only as a type does not order the files.
- A `.tsx`, `.jsx` or `.js` file is read with its JSX. A default import is not supported; write
  `import { default as name }`.
- `LAYOUT.shift`, a nested field and an enum member are the value they hold. The shader makes no
  struct for them.
- An object read as a whole, as in `get(word, PLANE.layer)`, is a module constant, as
  `const PLANE_layer = { at: 13, bits: 11 };` in the shader module would be. A struct of the program
  takes it by its field names, and each use names the one constant of that shader file. A function
  that writes such a parameter is refused.
- An array is what `const` of its values is in a shader module, and an index may be computed at
  run time. A list that holds a fraction is all float-written.
- `as const`, `satisfies` and a type annotation do not change a value. Where the compiler takes an
  assignment or a comparison, the editor does not report the literal type that `as const` gave the
  value.

A list or an object is read with or without `as const`. It is refused where its file writes it by
its own name. A write through another name, through `Object.assign` or from another file is not
seen, and the shader keeps the declared value.

| What the shader imports or reads | `TS8072` |
| --- | --- |
| a function or a class | `"pack" is a function of "./layout.ts", a plain TypeScript file. A shader module imports only constants from one.` |
| a `let` or a `var` | `"scale" is a variable of "./layout.ts", and host code can change it. Declare it with const, or pass it as a uniform.` |
| a value that needs a run | `"SIZE" of "./layout.ts" has no value at compile time: it calls "readSize()".` |
| a string, `null`, `undefined` or a `bigint` | `"LAYOUT.name" of "./layout.ts" is a string, which a shader has no value for.` |
| a `NaN` or an infinity | `"RATIO" of "./layout.ts" is NaN, which is not a constant a shader can hold.` |
| a constant read too early, or through a cycle | `"K" of "./layout.ts" has no value at compile time: it reads "B" before its declaration.` |
| what the compiler does not compute, such as `Math.random` or a namespace merged with an enum | a sentence that names it, `has no value at compile time: it needs a run of "Math.random".` |
| a default import | `"./layout" is a plain TypeScript file, and a default import of one is not supported. Import it by name: import { default as D } from "./layout".` |
| a list or an object that its file writes | `"LAYOUT" of "./layout.ts" is not constant: line 9 writes "LAYOUT.shift".` |
| a type | `"Params" is a type of "./layout.ts", a plain TypeScript file. A shader module imports only constants from one.` |
| an enum where a type is written | `"Mode" of "./layout.ts" gives a value and is not a type.` |
| a write by the shader | `"LAYOUT.shift" of "./layout.ts" is a constant of a plain TypeScript file, and a shader cannot write it.` |
| a function that writes a parameter that takes a list or an object of a plain file | `TS8073`: `… and "PLANE.layer" of "./layout.ts" is a constant of a plain TypeScript file, and a shader cannot write it.` |
| a write through a local name of such a list or object | `TS8099`: `"l" may name the object of "PLANE.layer" of "./layout.ts", …`, which says that a shader cannot write that constant |
| an object as a whole that no one struct of the program takes | `TS8022`: `"PLANE.layer" of "./layout.ts" is an object, and the compiler finds no one struct of the program for its fields. Reading it as a whole here is not supported yet.` |
| an enum object as a whole, a computed key, a list of objects, a re-export from a shader module | a sentence that says it is not supported yet |

A field that the shader does not read is never reported, so a host object may keep a
`name: "id"` beside its numbers. A read of the whole object reads every field, so each needs a
value a shader can hold.

A value that does not fit the field of its struct is `TS8072` on the read:
`"PLANE.layer.at" of "./layout.ts" is 1.5, which a field of type u32 cannot hold.`

**Publishing a package.** The `typeshade` condition lets one package publish its shader modules
beside the JavaScript it publishes for hosts, the way `types` sits beside `import`:

```json
{
  "name": "shade-noise",
  "version": "1.2.0",
  "exports": {
    ".": { "typeshade": "./src/index.shade.ts", "default": "./dist/index.js" },
    "./*": { "typeshade": "./src/*.shade.ts" }
  }
}
```

`import { fbm } from "shade-noise"` reads `src/index.shade.ts`, and
`import { hash } from "shade-noise/hash"` reads `src/hash.shade.ts`. A package that publishes <!-- doc-refs: skip — files of an example package, not paths of this tree -->
only shader modules needs no condition: `"exports": { "./*": "./src/*.shade.ts" }` resolves
through `default`. Write `typeshade` first in each map of conditions: plain `tsc` with the
README's `customConditions` takes the first condition a package writes that it knows, where this
rule tries `typeshade` wherever it is written, and the two then read one file. A package states
the compiler version it was written for as a `peerDependencies` range on `typeshade`, which npm
checks.

**One program, one module.**

- The module holds the entry file's declarations and what it re-exports and, of each imported
  file, the declarations those reach. An imported file's own entry points are left out, with the
  bindings only they read: nothing may call an entry point (Rule 8.6).
- Scope is TypeScript's. A declaration is named in its own file and, exported, in the files that
  import it, so a private `hash` in two files is two functions. Each file's constants, module
  variables, overrides and bindings are its own, and its functions read them.
- The module has one namespace (Rule 3.2). A declaration keeps its written name unless a
  declaration emitted before it holds that name, or it would hide a builtin another file calls;
  then it is emitted as `stem_name`, `stem` being its file's name without `.shade.ts`, and for a
  file of a package the package's name made a name before it, `shade_noise_noise_hash`, so the
  WGSL says where the function came from. A second rename of one name takes a number,
  `shade_noise_noise_hash_2`. The entry file's declarations are emitted first, so its names are
  its own. An entry point, a binding and an override keep the name written in the host contract. A target
  may spell one under a fresh emitted name, which the manifest records; two of one name in one module are `TS8023`, naming
  both files. For a binding, the sentence names the two remedies: declare it in one file and import
  it, or rename one.
- A program holds one copy of a package version. A file of a package is keyed by the package's
  `name`, its `version` and the file's path inside it, so two paths that reach one version, as a
  pnpm layout or a nested install gives a dependent its own, read one file: a binding it declares
  is declared once, and its functions are emitted once. Two versions of a package are two sets of
  files, each with its own scope, as two relative files are.
- A `declare` binding with no slot is numbered after the entry's own, so an import never moves a
  slot of the entry's.
- The bindings of an imported file keep their places (change 0210, Rule 6.1). The module can hold
  a binding of group `G` from that file. Then each binding that the file declares in group `G`, in the
  `declare` form or the call form, takes its place in the count, read or not. A binding that the module does not read leaves a gap and no
  text. A file of which the module holds no binding of `G` adds nothing to the count of `G`. A call
  form with a written slot keeps it, and the count goes on past it, read or not. A written slot can
  then meet a counted one, and that is `TS8099`.
- A generic function or class is compiled once per set of type arguments the program uses
  (Rule 8.9), and a static field is a constant when nothing in the program writes it (Rule 8.13).
- Two files may import each other. A call cycle through them is accepted like any other (Rule 8.4).

**One layout file for a shared group.** Modules that share a bind group import one layout file:

```ts
// layout.shade.ts
'use typeshade';
export interface Camera {
  matrix: mat4x4;
}
export declare const camera: group<1, uniform<Camera>>;
export declare const image: group<1, texture_2d<f32>>;
export declare const imageSampler: group<1, sampler>;

// fs.shade.ts
'use typeshade';
import { image, imageSampler } from './layout.shade.ts';

@fragment
export function fs(uv: location<0, vec2>): location<0, vec4> {
  return textureSample(image, imageSampler, uv);
}
```

In `fs.shade.ts`, `image` is binding 1 and `imageSampler` is binding 2, as in the layout file. A
vertex module that imports `camera` gets binding 0. When one file declares each binding of
group `G`, each module gives a binding of `G` the slot that the layout file has alone. Three
conditions apply:

- Declare each binding of the group in that file. A stage file that declares its own binding in
  the group is counted first, and it moves the others. A layout that is split over two files can
  differ between modules. The compiler reports neither case.
- Use one layout file for each shared group.
- Share a group other than 0. The compiler's own bindings stand in group 0, after the highest
  binding that the module holds (§1, Rule 6.11).

`reflect()` of one module reports the stages and the `sampleType` of its own reads. A host that
builds one bind group layout for several modules joins their rows. It takes the union of
`stages`. It takes the `sampleType` of the modules that read the texture, and `float` when one of them
reports `float`.

**A pure root alias (Rule 3.9, change 0126).** A requested file containing only the directive
and one value export-star preserves its terminal target as a whole module.
Here `k.shade.ts` is the alias; the first file supplies its target:

```ts
// new/k.shade.ts
"use typeshade";
declare const unused: uniform<f32>;
declare const gain: uniform<f32>;
function privateHelper(x: f32): f32 { return x * 2.; }
export function scale(x: f32): f32 { return x * gain; }

// k.shade.ts
"use typeshade";
export * from "./new/k.shade.ts";
```

Comments, whitespace and optional statement terminators do not change this form. Another
statement, even an empty `;`, makes it ordinary. Named, namespace and type-only re-exports,
multiple stars and exports with attributes remain outside this exception.

Follow further pure aliases through the existing resolver. The first ordinary target keeps
the declarations and module statements that direct compilation keeps, in the same order.
This includes unused bindings, private helpers, private entry points, types, constants,
module variables, overrides and existing directives. Dependencies of those declarations still
follow ordinary reachability. An alias cycle with no terminal target uses ordinary linking
and terminates without a new cycle diagnostic.

Bindings retain their names, groups and slots, including unused bindings before reached ones.
Package identity, version deduplication and private-name prefixes stay unchanged. A private
name stays private; each host entry call still takes only its reached bindings (§67).
A pure-looking dependency reached by an ordinary import or re-export remains selective.
Invalid retained declarations report the same error at the target's source span. This does
not add authored default exports or change their existing validation policy.

The requested alias path still names the generated module, header and host view (§64).
Its fusion origin defaults to that path; an explicit origin, including `""`, stays exact (§71).
Vite's `originNamespace` still identifies the requested path. Declaration spans remain in their
authored files, and watchers include every alias and loaded dependency. These identity fields
and existing private package prefixes can differ from a direct target's, so artifact byte
identity is not guaranteed. Compare declarations, binding layout and behavior under equal options.

**How each path reads the files.** `compile(source, { fileName, readDocument })` reads each import
through `readDocument`, which returns a file's text or `undefined`, and a package's
`package.json` through it too, so a host that reads from disk follows a package with no change;
`resolveImport` replaces the rule above, packages included. A compile with no `readDocument`
reads nothing: a file with no import compiles as it always has, and an import in one is
`TS8072`. A diagnostic located in an imported file carries that file's `fileName` and offsets.
An error of a program stands in one file. The candidates are, in order: the file that holds the
declaration or the expression the error is about, then each file that holds a use of it (the
entry's parameter or result that takes a struct, the call or the type that makes an instance of
a generic declaration, the type that names an imported struct), then each file on the way of imports up to the file the compile starts
from, which is the last. Each candidate has a place for the error: the declaration or the
expression in the first file; else the outermost use the file writes; else, where the front end
records no use, its re-export of the entry point that holds the use; else its import of the file below. The error stands in the first
candidate that reports the same error at that place when it is compiled on its own, and at that
place: the same code and sentence, about the same span, reported on the same span. Two sentences
that differ only in the remedy after the claim are the same, and the owner's is the one shown. Two spans are
the same when they end together and start together or with only `export`, optionally
`default`, and whitespace and comments between their starts; a nested expression is another span. An error of a
whole declaration starts at its `export`, whichever file the compile starts from. So an error
located in an imported file is one that file reports there when it is compiled on its own, and a
mistake of a file in the middle of a chain of imports is reported in that file and not again in each file above it. A
middle file whose own program reports the refusal at another of its calls (it makes the
instance first in another function) is no owner: the file above it reports the refusal on its
own use, or on its import of that file when it writes none. A file compiled on its own makes an instance of a
generic declaration once, at the first call that asks for it: when an imported file and the file
the compile starts from both make one refused instance, the imported file reports it, and the
other call adds nothing until that file is fixed. A warning stays where it is written. One case
is not covered yet (#1212): a file that holds a struct and the fragment entry that takes it, and
no vertex entry, reports the same sentence on its own for another reason, so the error stands in
that file and not in the file the compile starts from.
The Vite plugin (§64) and `typeshade sync` read from disk, and find a package from the module's own
directory up. `typeshade check` checks a shader module a checked file imports too, a package's
included, once, under its own path. The language service reads an import as its TypeScript half
does, from an open document or the host's `readDocument`, which it asks for `package.json` as
well, and shows a mistake in an imported file on that file, as `tsc` does. A host that serves
only files that begin with the directive serves `package.json` and each plain file that a shader
imports too. The Vite plugin compiles a shader again when a plain file it read changes.

**What is refused.** One code, `TS8072`, on the import, for every import the compiler does not
follow; a use of what it would have bound reports nothing more (Rule 12.4), and the editor merges
TypeScript's report of the same mistake (`TS2307`, `TS2305`, `TS2724`, `TS2459`, `TS2613`,
`TS1202`) into it.

| What the file writes                         | `TS8072`                                                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| a path that names no file                    | `Cannot find the shader module "./nosie.shade.ts" (looked for "src/nosie.shade.ts").`                                                 |
| a compile with no `readDocument`             | `"./noise.shade.ts" was not read: this compile has no readDocument. Pass compile() a readDocument that returns the file's text.`       |
| a re-export from a file without the directive | `"./util" is a plain TypeScript file, and re-exporting from one in a shader module is not supported yet. Import the names you use, and export constants of them.` |
| a package no `node_modules` holds            | `Cannot find the package "shade-noise" (looked in node_modules from "src" up).`                                                       |
| a subpath `exports` does not name, or maps to `null` | `"shade-noise" does not export "./warp": its package.json "exports" names no module for it.`                                   |
| the name alone, with no `exports`            | `"shade-noise" has no module to import by its name alone: its package.json has no "exports". Import one of its files, such as "shade-noise/noise.shade.ts".` The example is its `main`, or an `index.shade.ts` at its root or in `src/`, when that is a shader module; with none, `Import one of its files by its path in the package, "shade-noise/<path>".` |
| a `#` specifier (a package's `imports` field) | `"#noise" names a package's own import map, which a shader module does not read. Import the file by a relative path.`                |
| neither a relative path nor a package name   | `"/src/noise.shade.ts" is not a relative path or a package name. A shader module imports a file of its program by a relative path, such as "./noise.shade.ts", or a package by its name.` |
| a name the file declares and does not export | `"./noise.shade.ts" declares "hash" and does not export it. Export it there, or declare what you need in this file.`                  |
| a name the file does not declare             | `"./noise.shade.ts" has no export "fmb". Did you mean "fbm"?`                                                                         |
| a default import                             | `A shader module has no default export. Import the names you use: import { name } from "./noise.shade.ts".`                           |
| an import that names nothing                 | `This import names nothing, and importing a shader module does nothing else. Import the names you use: import { name } from "./noise.shade.ts".` |
| `import(...)`, `require(...)` or `import x = require(...)` | `A shader module is imported by an import declaration at the top of the file: import { name } from "./noise.shade.ts".` |
| a module namespace used as a value           | `"noise" is a module namespace, read one name at a time (noise.name). It is not a value.`                                             |

**A type-only import brings no value.** `import type { N }`, `import { type N }` and
`import type * as lib` bring what a type names, as TypeScript reads them, and so does a name that an
`export type` drops on its way. A read of one as a value (an operand, an argument, a call, `new`, a
static field, a base class, an override in `@compute([N])`) is `TS8022`, on the name, at each read,
in place of TypeScript's TS1361 and TS1362:
`"N" is a type here, not a value: this file imports it with "type". Write import { N } from "./noise.shade.ts".`,
or `"N" is a type here, not a value: a "type" import or export on its way to this file drops the value. Write that one without "type".`
As the size of an array it is the `TS8002` of any name that is no override (§24).

**Not yet.** A host file that imports a package's `.shade.ts` itself, through the Vite plugin: the
plugin writes a module's host view beside it, and a package's directory is not the project's to
write. A package's `imports` map (`#name`) is refused, as above.

A `declare function` of §79 is imported as any function is. Two files that declare one name with one
signature declare one function of the host, and two signatures are refused. A function of another
file with that name takes a fresh spelling, since the host's name cannot change.

## 69. Running a compiled program

A host that runs a compiled program with a pipeline of its own reads everything it needs from one
object, the program's **manifest** (Rule 11.10). `packModule(compile(source).module)` returns it,
and a module's host import gives it as its default export (§64). It is plain JSON, so a build
writes it to disk, a worker posts it and a cache stores it unchanged.

```ts
import { compile, packModule } from 'typeshade';

const program = packModule(compile(source).module, { console: true });
program.schema; // 5: a reader refuses a schema it does not know
program.wgsl; // the shader module's code
program.bindings; // each slot: group, binding, resource, the stages that reach it, its layout
program.entries; // each entry: stage, workgroup size, inputs, outputs, the bindings it reaches
program.console; // with { console: true }: recorded variant, enabled by default
program.variants?.console; // normal build: available variant, disabled until explicitly loaded
```

**A binding** carries its `group` and `binding`, its `resource` in `reflect()`'s words (a
uniform or storage buffer, a texture with its dimension, its element and its `sampleType`, a
storage texture with its format, a sampler and whether it compares), the `stages` whose entries
reach it, and a buffer's byte `layout` under its `rule`, `std140` for a uniform and `std430` for
storage, with every offset, size and stride the emitted WGSL assumes (Rule 6.8). A buffer with
no host layout says why in `noLayout`. The `_fp64` guard of a module using the `'float'` lowering
of `f64` is a binding like any other, marked `injected`: a 1 × 1 texture holding 1.0. A sampler has no `emittedGlsl`, and `gl.draws[].samplers` names the sampler of each texture (Proposal 0175).
A texture's `resource` carries `textureFormat` and a sampler's `samplerState` where the build declared them (§15, change 0181); a manifest packed with no declaration has neither, and a repack keeps the manifest byte for byte.
An `'integer'` manifest has no guard; fixed manifests keep the flavor they were packed with.
A uniform buffer's `resource` carries `glslBlock`, the name a WebGL2 host passes to `getUniformBlockIndex`; its members are named `<binding>.<field>`, such as `a.k` (Proposal 0178).

**An entry** carries its `stage`, its `workgroupSize`, its `inputs` and `outputs` with their
locations and builtins, and for each varying its `interpolate`, the effective interpolation as a
pair of the type and the sampling, both written (`["perspective", "center"]`, `["flat", "first"]`),
and its `emittedGlsl`, the name the GLSL shader declares for it,
the `bindings` it reaches through its calls with whether it writes each, a vertex entry's `vertex`
buffer (its user-defined inputs, the vertex attributes, loose or fields of a struct parameter,
tightly packed with their formats, each at the location written or given by the compiler, with its
`emitted` and `emittedGlsl` names, the layout `reflect().vertex` reports too; `emittedGlsl` is absent where
the GLSL tier refuses the entry's shader), and the `line` it is
declared on. `flat` is the first vertex of the primitive: a plain WebGL2 consumer gets that only
where it sets `WEBGL_provoking_vertex`.

**A struct** carries its `name`, its `emitted` name and its `fields`, and the byte layouts
`reflect().structs` reports for it: `uniform` is the std140 layout and `storage` the std430 one,
each present where every field is host-shareable under that rule (a `bool`, a handle type and a
runtime-sized array that is not the last field have none, and std140 refuses a two-row matrix, a
runtime-sized array, an `atomic`, which WGSL does not allow in a uniform, and an array of arrays,
which the compiler refuses in a uniform (§51)). A struct needs no binding to carry them, so a module of helpers gives a
host its offsets. A struct that is only an entry's interface carries neither. Each field of a
layout has a `shape` (`FieldLayout.shape` of `reflect()`), which says the element, the length
and the stride of an array and the column stride of a matrix, and has none for a field of an
emulated-double type.

**An optional feature** is one the program uses where the device has it. The runtime asks the
adapter for each entry of `optionalFeatures` that the adapter has, and a device that lacks one is
not refused at `createDevice()`, as it is for a `features` entry. `createDevice({ features })` that
names an optional feature itself keeps its refusal, since the host asked for it by name. The native
WGSL of an `atomic<vec2u>` program begins `enable atomic_vec2u_min_max;`, which a device without
the feature refuses at shader creation, so the manifest carries a second module, `atomicFallback`,
and `load()` on a device without the feature runs that one: it has no `enable`, holds each
`atomic<vec2u>` as a `vec2<u32>` of the same layout, and each `atomicStoreMax` and `atomicStoreMin`
appends a request to a log that the runtime owns, which a resolve pass folds into the elements
after the entry, in the one submission of the call. The result is the same as the native form's.
The CPU tier runs the program as it runs any other, and the WebGL2 tier runs a `@compute` entry
through its pass program, with no second module (§23, change 0194). A host that drives WebGPU itself reads
`reflect().optionalFeatures` and `packModule().optionalFeatures`, and `compile()` takes the option
`atomicFallback: true` for the second module's WGSL (the resolve entries are named
`<entry>__resolve`, and the host binds the log, `_atomicLog`, before it dispatches both). A form
the second module does not cover is not supported yet, with its issue: a request in a fragment
entry (#2338), a request in a loop with no compile-time bound (#2339), a dispatch with indirect
counts (#2345) and a request log past the device's buffer limit (#2346); `compile()` gives one
TS8099 for the first two with the option on, and `load()` throws a `TypeError` with the same
sentence, which names the case and never the feature. The log holds one request for each store of
each invocation, so its size is the invocations times the stores of one invocation, and the resolve
pass reads the whole log for each element: its cost grows with the elements times the requests (not
measured).

**The rest.** `overrides` with their types and defaults; `features`, the `GPUFeatureName`s a device
needs; `optionalFeatures`, present when the program has one, the features the program uses where
a device has them (`atomic-vec2u-min-max`, for an `atomic<vec2u>`, §23, change 0194); `console`, on request, the recorded variant's WGSL, its log table and its bindings, where
`_console` is added and recording is enabled by default; `variants.console`, the same shape but
disabled until requested, retained by normal builds only for reachable, recordable calls;
`ir`, on request, the program as portable IR, which the load-time emitter
reads (below); and `gl`, the GLSL ES 3.00 programs the WebGL2 tier runs (change 0054): each
vertex entry's (`gl.vertices`) and each fragment entry's (`gl.draws`), which a render pipeline
links in pairs and a full-screen draw draws with, and each compute entry's pass program
(`gl.computes`, a `PackGlCompute`), each with the names it binds by, or why it has none
(`{ none }`). Each is the program of its entry alone, so a compute entry that writes storage
leaves the module's draws theirs. A storage array's `dataTexture` is the texture GLSL ES 3.00 reads it from: its
internal format and the texels per element.

Imported compute-entry calls can select the same named override constants with an optional
third argument, `entry(bindings, workgroups, { constants })` (§67, change 0084). This also works
inside `device.fuse()`, retaining the owner-selected fp64 flavor and the plan's submission.
The program runtime continues to expose the resolved shape as `pipeline.workgroupShape`.

**Emit options.** `packModule(m, { emit })` emits the program under other options than the
defaults, the WGSL writer's own and a level: `level` (the optimizer's tier: `'O0'` writes the
lowered module as authored, `'O1'` runs only the passes that cannot change a computed value, and
`'O2'`, unless named, runs them all), `parens`, `fp64Flavor` and `plugins`. The manifest's `wgsl`,
its recorded variant's `wgsl`, its `glsl`, the fragment program of each of its WebGL2 draws and its
`bindings` are the ones those options emit, so a host that shows or ships the program under them
runs that program. `fp64Flavor` changes the bindings of a program that emulates `f64` too: the
`'float'` flavor binds the `_fp64` guard and the `'integer'` one binds none. The GLSL writer has
no level, so `level` is the WGSL's alone. The manifest records the level and the two named options
as `emit`, which the load-time emitter emits the program again under (below). A plugin is a
function, which a manifest cannot record, so `ir` with a plugin is a `TypeError` that says the
load-time emitter could not emit the program again. A word an option does not take is a
`TypeError` too, naming what the option takes, since a writer reads an unknown level as the full
optimizer, an unknown `parens` as `'minimal'` and an unknown flavor as `'float'`, and the manifest
would record it.

**The subgroup variant of a kernel call.** A kernel function's face may carry a second WGSL text
(§65, change 0119, Rule 11.23). When a WebGPU device opens, through `createDevice()`, from the
`device` or `runtime` it is given, or on the call layer's first call, and the adapter has the
`subgroups` feature, the runtime requests the feature (as it requests `timestamp-query`, never
required) and runs a known-answer probe on the device before the first call resolves: one
workgroup of 256 lanes folds a reduction and a scatter in the exact shape the variant emits, and
writes what it saw of its subgroups. Where the folds are their known answers, every kernel call
of that owner dispatches the subgroup variant of a face that has one, under the owner's flavor
of the emulated double; where they are not, the feature is absent, the device refused the probe
or `createDevice({ subgroups: 'off' })` kept it off, the call runs the function's own text.
`device.info.subgroups` is the observation, or `null`: the adapter's `subgroupMinSize` and
`subgroupMaxSize`, the `subgroup_size` and `num_subgroups` one workgroup of 256 lanes saw, and
whether a subgroup's lanes were consecutive. `device.statistics.variants` names the text the
last call of each kernel function dispatched. The probe runs once per device and is cached, so a
second owner of one device asks nothing of it; a fused plan (§71) runs the function's own text
in this version.

```ts
const shown = packModule(module, {
  emit: { level: 'O1', parens: 'minimal', fp64Flavor: 'integer' },
});
shown.emit; // { level: 'O1', parens: 'minimal', fp64Flavor: 'integer' }
const program = device.load(shown); // runs the WGSL its reader was shown, with the bindings it lists
```

**The program runtime.** `typeshade/runtime` loads a manifest and runs it on WebGPU, or on WebGL2
(Rule 11.11). It imports no front end. Shipped size depends on retained exports and chunking.
The all-exports fixture in `bun scripts/bundle-boundary.ts` measured 128,028 gzip bytes as one
file in paired Windows validation of the backend correctness fixes, including automatic fusion
and instance capabilities. Its measured split initial download is 35,086 bytes and the aggregate
is 129,192 bytes, below the retained 36,293/129,352 initial/aggregate caps.
`CHANGELOG.md` records the configuration, measurements and reviewed allowances.
Applications can omit unused exports through their bundler:

```ts
import { createDevice } from 'typeshade/runtime';
import particles from './particles.shade.ts'; // the manifest (§64)

const device = await createDevice({ programs: [particles] }); // or { device }, the host's own
const step = await device.load(particles).compute('step');
const frame = device.frame();
frame.dispatch(step, { params: { dt: 0.016 }, particles: gpuBuffer }, 64);
await frame.submit(); // console lines print here
```

- **The device** is the host's (`createDevice({ device })`, never destroyed), or one the Device
  requests with the features and limits `programs` need and the limits `createDevice({ limits })` names
  (change 0051); `device.native` is it either way (`null` on the CPU tier), and `device.limits`
  reports its limits. `device.textureCompression` lists the families of compressed texture formats
  that it holds (below).
- **The tier** is `device.tier`, `'webgpu'`, `'webgl2'` or `'cpu'` (change 0054). Given a device, the Device
  runs on the tier it belongs to: a `GPUDevice` or a `WebGL2RenderingContext`. Given none, it
  tries the tiers of `createDevice({ prefer })` in order, `['webgpu', 'webgl2', 'cpu']` by default;
  a list of one tier makes it required, and where no tier of the list is here the promise
  rejects, naming why for each. A `webgl2` Device with no context of its own runs on the call
  layer's WebGL2 context. On WebGL2 a compute entry runs as the pass program its
  manifest carries (`gl.computes`), which the runtime reads and never builds, so it still ships no
  compiler. A dispatch is recorded into `device.frame()` and runs at `submit()`, after every call and
  frame submitted before it. A plain value is packed when the dispatch is recorded and read back
  into nothing, as on WebGPU; a `Buffer` of scalars is the array it holds, and a dispatch that
  writes it writes back into it, which `read()` returns. Overrides are pinned in the pass program, one for
  each set of values. A 2D texture the entry reads is a runtime texture or a `WebGLTexture`, read
  with the sampler its calls pass it, as a draw reads one. A 2D array, 3D or cube texture is a
  `WebGLTexture` made for `TEXTURE_2D_ARRAY`, `TEXTURE_3D` or `TEXTURE_CUBE_MAP`, since a runtime
  texture is 2D. A depth texture is read through the comparison sampler its calls pass it, the
  shadow sampler GLSL ES 3.00 fuses the two into (a runtime sampler made with `compare`, or a
  `WebGLSampler` whose compare mode is set). An entry with no pass program is refused with a
  `TypeError` that gives its reason (a 1D, cube array or multisampled texture has no GLSL ES
  3.00 sampler, and WebGL2 renders to no `rgba8snorm` texture the entry writes). A storage
  texture is a runtime texture of the binding's format, which `device.texture({ storage: true })`
  makes on either tier: the dispatch reads its texels in before the first pass and draws them
  back after the last (§33). A host's own `WebGLTexture` is not supported yet on the WebGL2 tier
  (Rule 11.11), since the runtime has no way to learn its size, and so is a `texture_storage_2d_array`, since a runtime texture is 2D. The
  WebGL2 tier does not support recording a console yet (Rule 11.11):
  `load(m, { console: true })` is refused, and
  `configure({ runtime })` takes no WebGL2 context.

  A draw on WebGL2 links the vertex and fragment programs the manifest carries (`gl.vertices`,
  `gl.draws`), and keeps WebGPU's conventions: a texture's row 0 is the top row a pass draws, a
  fragment's `position` is WebGPU's, a stored depth is the value WebGPU stores, and
  `frontFace: 'ccw'` culls what WebGPU culls. `device.texture()` makes a 2D texture of one layer in
  any format WebGL2 has (a float target needs `EXT_color_buffer_float`, which the runtime turns on
  where the context has it), `write()` writes a region of it as `texSubImage2D`, and `read()` and
  `readFloats()` read it back as on WebGPU, depth32float included. A colour target is a runtime texture, or the runtime's context for its canvas: the
  pass draws into a texture of the drawing buffer's size and turns it over onto the screen, and
  `load: 'load'` starts from what the screen shows. A uniform binding is a block, a read-only
  storage array the data texture its binding names (`dataTexture`), a texture a runtime texture or
  a `WebGLTexture`, read with the sampler its calls pass it, and vertices and indices a typed
  array, a `Buffer`, uploaded again only when its host copy changes, or a `WebGLBuffer`. A
  `TypeError` names what the WebGL2 tier does not support yet, or what only WebGPU has (Rule
  11.11). Before creating a GL program, it refuses two
  selected stages that sample one texture binding with different samplers. A load-only stage
  adds no sampler requirement and keeps the other stage's sampler. For different sampler
  states, declare two texture bindings and bind the same host texture to both.
  It refuses a multisampled, layered or 3D texture.
  It refuses targets that blend or mask apart: that is not supported yet on the WebGL2 tier (Rule 11.11). It refuses a
  depth range other than 0 to 1 under a fragment that writes `frag_depth`. It refuses a depth bias
  on a format other than `depth24plus`, `depth32float` and `depth24plus-stencil8`. It refuses a
  non-zero depth-bias clamp when the context lacks `EXT_polygon_offset_clamp`. It refuses a draw that
  binds the depth attachment of its own pass as a texture. It refuses a frame's
  `encoder`, a pass's `raw` encoder and `device.submit(encoders)`.
  To learn what the WebGL2 tier refuses while you develop on WebGPU, run the host a second time
  with `createDevice({ prefer: ['webgl2'] })`.

  ```ts
  const device = await createDevice({ device: canvas.getContext('webgl2')! });
  const sky = await device.load(scene).render({ targets: ['rgba8unorm'] });
  const frame = device.frame();
  frame.pass({ color: [{ target: device.native, clear: [0, 0, 0, 1] }] }, (p) =>
    p.draw(sky, { sky: { color: [0.2, 0.4, 0.8, 1], z: 0.9 } }, { count: 3 }),
  );
  await frame.submit();
  ```

  ```ts
  const device = await createDevice({ prefer: ['webgl2'] }); // or { device: canvas.getContext('webgl2') }
  device.tier; // 'webgl2'
  const sums = array(new Float32Array(256));
  const frame = device.frame();
  frame.dispatch(await device.load(reduce).compute('main'), { values, sums }, 4);
  await frame.submit();
  await sums.read(); // what the dispatch wrote
  ```
- **A program** comes from `device.load(manifest)`, which refuses another schema, a manifest with
  `requires` (a host symbol, §79; beside it, `file` names the module) and a feature the device lacks. `program.compute(entry, options)` resolves to a cached pipeline, laid out from the
  manifest: the bindings its entries reach, visible to the stages that reach them. `program.render(state)`
  resolves to a cached `RenderPipeline`. The same state, with a default written or omitted, gives
  the same object. A state that differs only in `blendConstant` or in `depth.stencil.reference` gives a new `RenderPipeline` over
  the one GPU pipeline. A pipeline whose entries need more of a limit than `device.limits` reports is
  refused before WebGPU sees it: the promise rejects with a `TypeError` that names the entry, its
  line, the limit and both numbers (change 0051). `dispatch()` and `draw()` refuse with a `RangeError`
  a buffer larger than the device binds or makes, and a dispatch with more workgroups in one
  dimension than the device dispatches, each naming its limit. `RenderState` is the host's
  fixed-function state. It holds the colour targets, the blend constant, the depth, the topology,
  the culling and the multisampling. The stencil test, the depth bias and the sample mask belong to
  those objects. The values of the program's overrides are below. Every key of it, and of each object in it, is checked. An unknown
  key is a `TypeError` that names the key. A WebGPU name, such as `depthBias` or `stencilFront`,
  is refused with its TypeShade name. On `depth`,
  `primitive`, `multisample` or an object target, the sentence also names the keys that object
  takes. A target whose format cannot hold the output at its location is refused before WebGPU
  sees it. The targets of a pass are checked the same way: an unknown key on `PassTargets`, a
  colour entry, a depth attachment or its `stencil` object is a `TypeError` that names the key.
- **A pipeline sets a stencil test, a depth bias and a sample mask.** `depth.stencil` takes `compare`, `failOp`, `depthFailOp` and `passOp`, which apply to both faces. `front` and `back` each override one face, field by field. The defaults are `'always'`, `'keep'` and a full mask. `readMask` and `writeMask` take whole numbers up to 4294967295, and both tiers keep the low 8 bits. `depth.stencil` needs a depth format with a stencil aspect, and a pass whose depth attachment has the same format. A line or a point uses the front face.

  The reference of a draw is the `depth.stencil.reference` of its pipeline when it declares one. Otherwise it is the pass value. `pass.setStencilReference(reference)` sets the pass value, which is 0 at each pass start. A pipeline without `depth.stencil` sets no reference. A reference is a whole number from 0 to 255.

  `depth.bias` takes `constant`, `slopeScale` and `clamp`, each 0 by default. A negative `constant` or `slopeScale` lowers the depth of a fragment. The unit of `constant` is the smallest depth step of the format. A non-zero bias on a line or point topology is refused.

  The WebGL2 tier takes a bias on `depth24plus`, `depth32float` and `depth24plus-stencil8`. Measured on SwiftShader at window depths 0.25, 0.5 and 0.75. From window depth 0.25 up, its constant offset is at least the WebGPU offset and at most twice it. Measured on SwiftShader, below 0.25 the WebGL2 offset is 8 times the WebGPU offset at 0.0625, and 4 times at 0.125. Below window depth 0.0625 the ratio is not measured. It is expected to grow as the depth falls (inference: it doubles each time the depth halves). The slope offset is the same on both tiers. A non-zero clamp needs `EXT_polygon_offset_clamp`.

  `multisample.mask` takes a whole number. A mask other than the default with a count other than 1 is refused on both tiers. At count 1, bit 0 keeps or drops the draw. The next two fragments show a decal and a stencil outline:

  ```ts
  // Decal: a coplanar draw that wins the depth test. A bias on depth32float-stencil8 is refused on WebGL2.
  const decal = await program.render({
    vertex: 'vs', fragment: 'fs', targets: [format],
    depth: { format: 'depth32float', bias: { constant: -2 } },
  });
  ```

  ```ts
  // Stencil outline. The mark ignores depth: compare 'always' and write false. Each pipeline declares
  // its reference, so neither draw depends on the pass value. Pass 1 writes the reference, 1, where the
  // shape is drawn. A value that changes from draw to draw needs pass.setStencilReference before it.
  const mark = await program.render({
    vertex: 'vs', fragment: 'fs', targets: [format],
    depth: { format: 'depth24plus-stencil8', compare: 'always', write: false, stencil: { passOp: 'replace', reference: 1 } },
  });
  // Pass 2 keeps the depth and the stencil, and draws where the stencil is not 1.
  const outline = await program.render({
    vertex: 'vs', fragment: 'fs', targets: [format],
    depth: { format: 'depth24plus-stencil8', write: false, stencil: { compare: 'not-equal', reference: 1 } },
  });
  frame.pass({ color: [{ target: colour }], depth: { target: depthBuffer } }, (pass) => {
    pass.draw(mark, markBindings, shape);
  });
  frame.pass(
    { color: [{ target: colour, load: 'load' }], depth: { target: depthBuffer, load: 'load' } },
    (pass) => {
      pass.draw(outline, outlineBindings, shape);
    },
  );
  ```

- **Overrides are set by name.** An override is a specialization constant: the pipeline sets it
  (§15), so a pipeline made with no values takes the default each declaration states.
  `render({ constants })` and `compute(entry, { constants })` take a record of override name to
  value, which every stage of the pipeline is created with as WebGPU's `constants`, keyed by the
  name the source declares, which is the name the WGSL declares. An override the record leaves
  out keeps its default. A name the manifest's `overrides` does not list is a `TypeError` that
  names the program's overrides; a value its type cannot hold is a `TypeError` that says what the
  type takes: an `f32` takes a finite number no larger than 3.4028234663852886e38 in magnitude,
  an `i32` or a `u32` a whole number in its range, and a `bool` a boolean or a number, where 0
  is false. WebGPU alone would report a validation error with no name of the source in it, or
  convert the value silently. The pipeline cache keys on the values: two states that differ in
  an override are two pipelines, and the same values give the same pipeline back.

  ```ts
  const program = device.load(scene);
  const fine = await program.render({ targets: ['bgra8unorm'], constants: { quality: 3 } });
  const coarse = await program.render({ targets: ['bgra8unorm'], constants: { quality: 1 } });
  const step = await program.compute('step', { constants: { iterations: 64 } });
  ```
- For a compute entry whose `@compute([…])` dimensions use an override, `ComputePipeline.workgroupShape`
  is the resolved shape for that pipeline. Select the size in ordinary TypeScript from the input
  shape, then use it both as the override and to calculate dispatch workgroups:

  ```ts
  const size = columns >= 4096 ? 256 : 64;
  const pipeline = await program.compute('reduce', { constants: { WG_SIZE: size } });
  const groups = Math.ceil(columns / pipeline.workgroupShape[0]);
  frame.dispatch(pipeline, { input, output }, groups);
  ```

  The same override can size a workgroup scratch array and participate in shader calculations.
  The pipeline cache keeps each selected value set. WebGL2 accepts the declared default shape and
  refuses a non-default specialized workgroup shape because its compute lowering cannot
  specialize it. To compare with the CPU oracle, pass the same record to
  `compileModule(module, { overrides: { WG_SIZE: size } })` or
  `compileModuleJs(module, { overrides: { WG_SIZE: size } })`; the CPU dispatch uses that shape and
  allocates the scratch array at the selected length.
- **A texture is laid out by the calls that read it.** A texture's bind group layout names a
  `sampleType`, and the manifest gives it with the rest of the binding's resource, computed from
  the calls that read the texture (`reflect()` reports the same word): `depth` for a depth
  texture, `uint` or `sint` for an integer one, `float` for an `f32` texture that a call pairs
  with a `sampler` (a `textureSample` of any form or a `textureGather`, in an entry or in a
  function an entry calls, through a helper's parameters or a `const` of the texture as well),
  and `unfilterable-float` for every other `f32` texture: one the program only loads, measures
  or counts, one no entry reaches, and a multisampled one, which no sampler reads. The runtime
  lays the texture out by it. An `unfilterable-float` layout takes every format a `float` one
  takes, and the 32-bit float formats (`r32float`, `rgba32float`) that a `float` layout refuses,
  where WebGPU names the layout in its error and not the binding. A sampler binding is a
  filtering one, so a texture a sampler reads takes a filterable format; a host that samples an
  unfilterable format through a non-filtering sampler, which a program cannot say, is not
  covered. A manifest written before the sample type existed carries none, and the runtime lays
  its texture out from its element.

  ```ts
  // The program declares `level: texture_2d<f32>` and reads it with textureLoad alone.
  const level = device.texture({ size: [width, height], format: 'r32float' });
  const effect = await device.load(program).render({ targets: [format] });
  frame.pass({ color: [context] }, (pass) => pass.draw(effect, { level }, { count: 3 }));
  ```
- **Bindings go by name.** A draw or a dispatch takes `{ name: value }`: a plain host value
  (Rule 8.21), packed by the binding's layout into buffers the runtime reuses; for a storage
  array with no size, a `Buffer` of the scalars (§65), uploaded on its first use and bound as it
  is after, a zeroed one made on its first use on WebGPU with no upload (§65); a `Texture` or a `Sampler` from
  `device.texture()` and `device.sampler()`; or the host's own `GPUBuffer`, `GPUTexture` or
  `GPUSampler`. An unknown name, a missing binding and a value of the wrong shape are a
  `TypeError` naming the entry, its line and the binding. A plain value is packed into a buffer
  of its own at each draw and each dispatch, so draws of one pass that bind different values of
  one binding each read their own (a camera per layer, say); a `Buffer` is one buffer every
  draw shares. A value that is no array is passed as plain data at each draw (change 0138,
  Amendment A11, Q3). A frame that repeats its shapes creates no GPU object.
- **Bindings are typed from the manifest** (change 0030). A module's default export carries the
  bindings each entry reaches (§64), and the runtime carries them through: `device.load(program)` is
  a `Program` of them, `compute(entry)` a pipeline of that entry's bindings, `render(state)` one
  of the bindings its vertex and fragment entries reach, and `draw` and `dispatch` take those.
  `tsc` then refuses a misspelled binding, a missing binding or field, a value of the wrong shape
  (a `vec3` for a `vec4`) and an entry name the program does not have, at the argument. A buffer
  takes its host value (Rule 8.21), for a storage array with no size a `Buffer` of the scalars,
  or the host's own buffer; a texture or a
  sampler takes the runtime's or the host's own object. `BindingsOf<typeof program, 'vs'>` names
  one entry's bindings. A manifest read from JSON or packed at run time is `Pack` with no
  argument, which takes any bindings, and the runtime's refusals above stay for it and for what a
  type cannot say (an array's length, a texture's format). `render()` with no entry names types
  its draws by any one entry's bindings, since the types do not know which entry is the
  program's only one of a stage.

  ```ts
  import mesh from './mesh.shade.ts';
  const pipeline = await device.load(mesh).render({ vertex: 'vs', fragment: 'fs' });
  pass.draw(pipeline, { veiw: { viewProj, time } }, geometry);
  //                    ~~~~ tsc: an error at this argument, which names "veiw"
  ```
- **A frame** is one encoder: `frame.dispatch()` and `frame.pass(targets, record)`, a render pass
  into textures or a canvas context, then `submit()`. A host that owns its encoders records with
  `pipeline.dispatch(encoder, …)`, or with `pipeline.dispatch(pass, …, { encoder })` and
  `pipeline.draw(pass, …, { encoder })` into a pass, and submits with `device.submit(encoder)`. A
  host pass needs `{ encoder }`, the `GPUCommandEncoder` that began the pass, because WebGPU gives
  no way from a pass to its encoder and the runtime holds the buffers of a record until that
  encoder is submitted. A call into a host pass with no `{ encoder }` is
  refused, except into the `raw` pass of the `frame.pass` that is running. `{ encoder }` with a target
  that is not a host pass is refused, and so is `{ encoder }` on WebGL2. A pass that was given
  another encoder than before is refused, and so is an encoder that `device.submit` took already. The
  runtime cannot check that the encoder is the one that began the pass. A host that submits with
  `device.queue.submit` gives the runtime no event, and the buffers of that encoder stay until
  `await device.dispose()`.

  ```ts
  const pass = encoder.beginComputePass();
  pipeline.dispatch(pass, { params, xs, out }, 1, { encoder });
  pass.end();
  await device.submit(encoder);
  pipeline.dispatch(pass, { params, xs, out }, 1);
  //  ^ refused: dispatch() into a GPUComputePassEncoder needs the encoder that began the pass:
  //    write dispatch(pass, bindings, workgroups, { encoder }).
  ```
- **A pass sets its viewport, scissor and blend constant.** `pass.setViewport(x, y, width, height,
  minDepth?, maxDepth?)` sets a sub-viewport, and its depth range, which is 0 to 1 when the depths
  are omitted. `pass.setScissorRect(x, y, width, height)` clips the draws that follow to a
  rectangle, which the runtime clips to a `Texture` or canvas target. `pass.setBlendConstant(color)`
  sets the constant that a `constant` blend factor reads. `pass.setStencilReference(reference)`
  sets the reference of the stencil test, a whole number from 0 to 255, which is 0 at each pass
  start. The defaults are the whole attachment,
  the depth range 0 to 1 and the blend constant `[0, 0, 0, 0]`, each set again at the start of
  every pass. A pipeline that declares `blendConstant` sets its own constant for each draw. A draw
  whose pipeline declares none, and that follows a draw that declared one, gets the pass value
  again. On WebGL2 a pass sets its viewport, depth range and blend constant at its start, and gives
  the host's back at its end. It leaves the scissor test off. It leaves the colour, depth and
  stencil write masks full. It leaves the stencil test, the stencil functions and operations, and
  the polygon offset as its last draw set them. A declared constant of a host's own WebGPU pass is
  set for that draw. The runtime does not set the pass value again in that pass.

  The render-state names correspond to these WebGPU names:

  | WebGPU name | TypeShade name | Refused by |
  | --- | --- | --- |
  | `setViewport` | `RenderPass.setViewport(x, y, width, height, minDepth?, maxDepth?)` | WebGL2: a depth range other than 0 to 1 under `frag_depth` |
  | `setScissorRect` | `RenderPass.setScissorRect(x, y, width, height)` | none |
  | `setBlendConstant` | `RenderPass.setBlendConstant(color)` | none |
  | `setBlendConstant` (pass only in WebGPU) | `RenderState.blendConstant` | none |
  | `depthCompare` | `RenderState.depth.compare` | none |
  | `depthWriteEnabled` | `RenderState.depth.write` | none |
  | `GPUCompareFunction` | `CompareFunction` | none |
  | `stencilFront`, `stencilBack` | `RenderState.depth.stencil.front`, `RenderState.depth.stencil.back` (the shared face fields apply to both) | none |
  | `GPUStencilFaceState.compare` | `RenderState.depth.stencil.compare` | none |
  | `GPUStencilFaceState.failOp`, `depthFailOp`, `passOp` | `RenderState.depth.stencil.failOp`, `depthFailOp`, `passOp` | none |
  | `GPUStencilOperation` | `StencilOperation` | none |
  | `stencilReadMask`, `stencilWriteMask` | `RenderState.depth.stencil.readMask`, `writeMask` | none |
  | `setStencilReference` | `RenderPass.setStencilReference(reference)`, `RenderState.depth.stencil.reference` | none |
  | `depthBias` | `RenderState.depth.bias.constant` | WebGL2: a non-zero value on a format other than `depth24plus`, `depth32float` and `depth24plus-stencil8` |
  | `depthBiasSlopeScale` | `RenderState.depth.bias.slopeScale` | WebGL2: a non-zero value on a format other than `depth24plus`, `depth32float` and `depth24plus-stencil8` |
  | `depthBiasClamp` | `RenderState.depth.bias.clamp` | WebGL2: a non-zero value when the context lacks `EXT_polygon_offset_clamp` |
  | `GPUMultisampleState.mask` | `RenderState.multisample.mask` | both tiers: a mask other than the default with a count other than 1 |
  | `loadOp` | `PassTargets.color[].load`, `DepthAttachment.load` | none |
  | `clearValue` | `PassTargets.color[].clear` | none |
  | `depthClearValue` | `DepthAttachment.clear` | both tiers: a value outside 0 to 1 |
  | `storeOp` | `PassTargets.color[].store` | both tiers: `'discard'` on a canvas target |
  | `depthStoreOp` | `DepthAttachment.store` | none |
  | `GPUStoreOp` | `'store'` or `'discard'` | none |
  | `depthReadOnly` | `DepthAttachment.readOnly` | WebGL2: a draw that binds the attachment as a texture |
  | `stencilClearValue` | `DepthAttachment.stencil.clear` | both tiers: a value outside 0 to 255 |
  | `stencilLoadOp` | `DepthAttachment.stencil.load` | none |
  | `stencilStoreOp` | `DepthAttachment.stencil.store` | none |
  | `stencilReadOnly` | `DepthAttachment.stencil.readOnly` | WebGL2: a draw that binds the attachment as a texture |

  A scissored user-interface pass sets the rectangle from a layout box. The box may hold
  fractions, so each side is rounded, and the whole attachment is restored before the draws that
  follow:

  ```ts
  const box = panel.getBoundingClientRect();
  frame.pass({ color: [{ target: colour, load: 'load' }] }, (pass) => {
    pass.setScissorRect(
      Math.round(box.x),
      Math.round(box.y),
      Math.round(box.width),
      Math.round(box.height),
    );
    pass.draw(uiPipeline, uiBindings, quad);
    pass.setScissorRect(0, 0, width, height);
    pass.draw(hudPipeline, hudBindings, quad);
  });
  ```

  Two views side by side. Each view sets its viewport before its draws, and the sizes are whole
  numbers:

  ```ts
  const half = width >> 1;
  frame.pass({ color: [{ target: colour }] }, (pass) => {
    pass.setViewport(0, 0, half, height);
    pass.draw(scene, sceneBindings, geometry);
    pass.setViewport(half, 0, half, height);
    pass.draw(scene, sceneBindings, geometry);
  });
  ```

  A pipeline's constant, and a pass constant that a draw of another pipeline reads:

  ```ts
  const glow = await program.render({
    vertex: 'vs',
    fragment: 'fs',
    targets: [
      {
        format,
        blend: {
          color: { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' },
          alpha: { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' },
        },
      },
    ],
    blendConstant: [0.25, 0.5, 0.75, 1],
  });
  frame.pass({ color: [{ target: colour, load: 'load' }] }, (pass) => {
    pass.setBlendConstant([0, 0, 0, 1]);
    pass.draw(glow, sceneBindings, geometry); // the pipeline's constant, 0.25, 0.5, 0.75, 1
  });
  ```
- **A pass attachment stores or discards, and a depth aspect is read-only.** A colour target and a depth attachment take `store`, which is `'store'` or `'discard'`. The default is `'store'`. A discarded attachment reads as zero afterwards on both tiers. On WebGL2 the pass clears it to 0 at its end. That clear may cost the bandwidth that `'discard'` saves on a tile-based or integrated GPU. The cost is not measured on a device yet. A canvas colour target refuses `'discard'`.

  A depth attachment takes `readOnly`, `true` or `false`. A read-only aspect takes no `clear`, `load` or `store`. A pipeline that writes depth is refused on a pass whose depth aspect is read-only. Set `depth.write` to `false`. A pipeline that writes stencil is refused on a pass whose stencil aspect is read-only. Set the stencil write mask to 0, or give the attachment `stencil: { readOnly: false }`. The WebGL2 tier refuses a draw that binds the depth attachment of its own pass as a texture. Sample it in a later pass.

  The `stencil` object of a depth attachment takes `clear`, `load`, `store` and `readOnly`. It follows the depth aspect for each field it omits. Its `clear` is a whole number from 0 to 255. A stencil clear needs a stencil `load` of `'clear'`. `stencil: { readOnly: false }` differs from `stencil: {}`. A depth format with no stencil aspect takes no `stencil`. A depth `clear` takes a number from 0 to 1, whatever the load. The next two fragments show a discarded depth and a translucent pass:

  ```ts
  // A discarded depth and stencil. The colour is kept. The depth and the stencil are not read after
  // the pass. The stencil store follows the depth store unless its stencil object sets its own.
  frame.pass(
    { color: [{ target: colour }], depth: { target: depthBuffer, store: 'discard' } },
    (pass) => {
      pass.draw(scene, sceneBindings, geometry);
    },
  );
  ```

  ```ts
  // Translucent pass: depth-tested against the opaque depth, and not written. The depth attachment is
  // read-only, so the pipeline sets write: false.
  const glass = await program.render({
    vertex: 'vs',
    fragment: 'fs',
    targets: [format],
    depth: { format: 'depth24plus', compare: 'less', write: false },
  });
  frame.pass(
    { color: [{ target: colour, load: 'load' }], depth: { target: depthBuffer, readOnly: true } },
    (pass) => {
      pass.draw(glass, glassBindings, panes);
    },
  );
  ```

- **A texture reads back as bytes or as numbers, and reads what was submitted before the call.**
  `texture.read()` copies every texel back as bytes: rows tightly packed, as many bytes to a texel
  as the format has, its channels in the format's order (a `bgra8unorm` texel is blue, green, red,
  alpha). It takes any uncompressed colour format and `depth32float`; a compressed format and the
  other depth and stencil formats reject with a `TypeError` that names what `read()` copies.
  `texture.readFloats()` resolves to a `Float32Array` of the same texels' channels as numbers, one
  to each channel, in the same order: a float format decoded (a half float exactly, and the packed
  `rg11b10ufloat` and `rgb9e5ufloat`), a `unorm` format 0 to 1, an `snorm` format -1 to 1, and
  `depth32float` its depth. An sRGB format gives the numbers it stores, as its bytes hold them,
  and not the linear values a shader reads. An integer format rejects with a `TypeError` that
  names `read()`, which gives its bytes. An array texture gives the layer that the option `layer` names,
  layer 0 when it is omitted, and level 0 unless `mipLevel` says another (change 0050). A 3D texture
  gives its first slice, and a `layer` past 0 of a 3D texture rejects with a `TypeError`. A texture
  that `device.texture()` makes has `mipLevelCount` levels, so a `mipLevel` past the last rejects; a
  texture that wraps the host's own `GPUTexture` has the levels of that object. The WebGL2 tier makes a texture of one layer,
  so a `layer` past 0 rejects there.

  A read reads what was submitted before the call. Its copy is recorded and submitted before the
  read awaits anything, so the queue runs it after every submit made before the call and before
  every one made after it: a frame submitted while the read is pending draws after the copy, and
  the bytes or the numbers are the texture as it was. `frame.submit()` and `device.submit(…)` hand the
  queue their commands before their own first `await`, so a frame counts as submitted from the
  call and not from the moment its promise resolves, and a frame that is recorded and not yet
  submitted is not read. The read keeps the size the texture had at the call, whatever `resize()`
  does after.

  ```ts
  const hdr = device.texture({ size: [width, height], format: 'rgba16float' });
  // …a frame draws into it, and is submitted…
  const radiance = await hdr.readFloats(); // r, g, b, a of each texel, row by row
  const halves = await hdr.read(); // the same texels' bytes, 8 to a texel
  ```

- **A host writes bytes into a texture, and a write is ordered as a read is** (change 0050).
  `texture.write(data, { layer, mipLevel, origin, size })` copies bytes into a rectangle of one
  layer and one mip level of a 2D or 2D-array texture, on all three tiers. `layer` and `mipLevel` are
  0 when omitted. `origin` is `[x, y]` in the texels of that level, `[0, 0]` when omitted. `size` is
  `[width, height]`, and when omitted it is the rest of the level from `origin`.

  `data` is an `ArrayBufferView`. Its bytes have the layout that `read()` gives: rows tightly packed,
  the top row first, as many bytes to a texel as the format has, and the channels in the format's
  order. A `bgra8unorm` texel is blue, green, red, alpha. A half-float format takes the half-float
  bits, and the host converts its numbers first. `byteLength` is `width × height × the bytes of a
  texel`, exactly. The runtime reads the bytes from the `byteOffset` of the view for its
  `byteLength`, and ignores the element type. It copies them at the call, so the host may reuse its
  array when `write()` returns.

  `write()` takes the uncompressed colour formats, and the compressed formats as blocks (below). These are
  refused with a `TypeError`, before the
  call reaches the tier, and the refused call leaves the texture as it was:

  - `data` that is no `ArrayBufferView`, or that has another length than the region takes;
  - a `layer` or a `mipLevel` that is no whole number in range, an `origin` or a `size` that is no
    pair of whole numbers, and a region that passes the level;
  - a 3D texture, a multisampled texture and `depth32float` (`write() cannot write a depth32float
    texture`);
  - the other depth and stencil formats, as "not supported yet", since they have no byte layout
    here (a compressed format takes blocks, change 0186);
  - an `snorm` format on the WebGL2 tier, which its read-back refuses too;
  - a texture that was destroyed.

  Two refusals come from the RHI of the tier and not from the front check. A texture that wraps the
  host's own `GPUTexture` has no layer count that the runtime knows, so a `layer` past its layers is
  refused as `writeTexture: layer N is not one of the M layers of this texture.` And a host texture
  without `COPY_DST` is refused with the `COPY_DST` text. While a kernel call waits in the queue,
  these two reach the texture's failure slot and not `write()`: the next `read()` or `readFloats()`
  rejects with them, as the next paragraph says.

  The WebGL2 tier makes a texture of one layer, so a `layer` past 0 is refused there with the layer
  text, and a `mipLevel` past the `mipLevelCount` of the texture is refused on every tier with the
  level text. The words of each refusal are
  pinned by `src/runtime/host-texture-write.test.ts`.

  A `TextureView` from `texture.view({ baseMipLevel, mipLevelCount })` is a binding and a pass
  target (change 0177). A sampled binding takes a view of any range. A storage binding and a
  colour or depth target of `frame.pass()` take a view of exactly one level, and the pass has the
  size of that level, which the viewport and the scissor default to. A view of more than one
  level there, and a `Texture` of more than one level, are refused with a `TypeError` that names
  `view({ baseMipLevel, mipLevelCount: 1 })`. On WebGL2 the runtime sets the level range of a
  texture it made before each draw, never that of a host texture, and refuses as "not supported
  yet" a draw that samples two different ranges of one texture or a range that meets the attached
  level. A call's image still binds every level. `src/runtime/texture-view-targets.test.ts` pins
  the words.

  `texture.generateMipmaps()` and `frame.generateMipmaps(texture)` fill levels 1 and up from level 0
  (change 0177). A texel of a level is the mean of the texels of the level before it that it covers,
  taken on each axis alone: 1 texel where the level before has 1, 2 where it is even, 3 where it is
  odd, so every texel is read. `r8unorm`, `rg8unorm`, `rgba8unorm`, `bgra8unorm` and `rgb10a2unorm`
  give the same bytes on every tier (the integer mean, rounded half up). The other colour formats
  give the mean of the values a shader reads, which can differ in the last bit. An snorm, integer,
  depth, stencil or compressed format, a 32-bit float format or `rg11b10ufloat` on a WebGL2
  context that lacks `EXT_color_buffer_float`, a 16-bit float format on one with neither that nor
  `EXT_color_buffer_half_float`, `rg11b10ufloat` on a WebGPU device without
  `rg11b10ufloat-renderable`, and a texture of another device are refused with a `TypeError`. A
  texture of one level has nothing to fill: after the format check the call does nothing, so a
  one-level snorm texture is still refused. `frame.generateMipmaps()` is ordered
  with the passes of its frame. `texture.generateMipmaps()` makes its own frame and submits it, so a
  frame that is not yet submitted is not seen. `src/runtime/generate-mipmaps.test.ts` pins the words.

  A write is ordered as a read is ordered. A frame or a call that is submitted after `write()` sees
  the bytes. One that is submitted before it sees what the texture held. A `read()` or `readFloats()`
  that starts after the call reads the bytes, and one that starts before it reads what was there.
  On WebGPU the write is on the queue when `write()` returns, unless a kernel call waits in the
  queue: then the write waits behind it. On WebGL2 a write always goes through the queue. A write that waits and then fails leaves its
  error on the texture, and the next `read()` or `readFloats()` of the texture rejects with it once.

  ```ts
  const atlas = device.texture({ size: [256, 256, 4], format: 'rgba8unorm' });
  atlas.write(layer2Bytes, { layer: 2 }); // the whole of layer 2: 256 × 256 × 4 bytes
  atlas.write(tile, { layer: 2, origin: [64, 64], size: [32, 32] }); // a 32 × 32 tile of layer 2
  const layer2 = await atlas.read({ layer: 2 }); // layer 2, tightly packed
  ```
- **A host makes a texture of compressed blocks, and chooses its files before it fetches** (change
  0186). `device.textureCompression` is a read-only list of the families that the device holds, in
  the order `'bc'`, `'etc2'`, `'astc'`, and it is known when `createDevice()` resolves. A family is
  held on WebGPU when the device has `texture-compression-bc`, `-etc2` or `-astc`. On WebGL2,
  `'etc2'` and `'astc'` each come from one extension, and `'bc'` only when `WEBGL_compressed_texture_s3tc`,
  `WEBGL_compressed_texture_s3tc_srgb`, `EXT_texture_compression_rgtc` and `EXT_texture_compression_bptc`
  are all present, so that the word means the same on both GPU tiers. The CPU tier reports `[]`.
  A device that the runtime requests asks for each of the three features its adapter has, and never
  requires one. A `GPUDevice` or a context that the host hands in reports what it was made with.

  `device.texture({ size, format, mipLevelCount })` takes the BC, ETC2, EAC and ASTC names of WebGPU
  (52 names, with the `-srgb` form where there is one) for a held family. The width and the height of
  level 0 are multiples of the block. The texture is sampled and written, and nothing else. It takes
  no `storage`, no `sampleCount` above 1 and no `dimension: '3d'`. A pass refuses it as a target,
  and `read()` and `readFloats()` refuse it. The host writes each level.

  `write(data, { mipLevel, origin, size })` takes whole blocks, row by row, the top row first on both
  GPU tiers: `ceil(width / blockWidth) × ceil(height / blockHeight) × the bytes of a block`, exactly.
  `origin` falls on a block edge. `size` falls on a block edge or reaches the edge of the level, so a
  level of 2 × 2 texels of a 4 × 4 format is one block. The shader does not change: the texture binds
  where a module declares a `texture_2d<f32>`, and a sampler filters it.

  Each refusal is a `TypeError` before the tier is called, and `src/runtime/device-texture-compression.test.ts`
  pins its words:

  - a format of a family the device does not hold: `texture(): bc7-rgba-unorm is not supported yet on this
    device (Rule 11.11). It holds astc.` The last sentence names the families that the device holds,
    or says `It holds no compressed format.`, which is all the CPU tier says. A WebGL2 context that has S3TC
    and not the other BC extensions makes BC1 to BC3 and says `It holds part of bc (bc1-rgba-unorm, bc2-rgba-unorm, bc3-rgba-unorm).`;
  - a size that is not in multiples of the block, `storage`, `sampleCount` and `dimension: '3d'`;
  - a `write()` whose region cuts a block, or whose data has another length than the region takes.

  A decode to `rgba8unorm` on a device that lacks the family is later work (OD-11). A host
  that lacks the family fetches an uncompressed format, which takes 16 times the memory of ASTC 8x8.

  ```ts
  const family = ['astc', 'bc', 'etc2'].find((f) => device.textureCompression.includes(f));
  const format = family
    ? { astc: 'astc-8x8-unorm', bc: 'bc7-rgba-unorm', etc2: 'etc2-rgb8unorm' }[family]
    : 'rgba8unorm'; // no family: fetch an uncompressed file
  const rock = device.texture({ size: [2048, 2048], format, mipLevelCount: 12 });
  rock.write(await fetchBlocks(`rock.${family}.0`)); // level 0, whole
  rock.write(await fetchBlocks(`rock.${family}.3`), { mipLevel: 3 });
  rock.write(page, { origin: [512, 256], size: [136, 136] }); // one page of blocks
  ```
- **What a host writes, and what it may leave out.** The JSDoc of `RenderState`, `PassTargets`,
  `Geometry`, `TextureOptions` and `SamplerOptions` gives each field's default, which the API
  reference shows. A plain options object of `device.sampler()` or `device.texture()` that sets a key the options do not take
  is refused with a `TypeError` that names the key and the keys taken (OD-13). `render()` picks the program's only vertex and fragment entry, or the ones
  `vertex` and `fragment` name, and `fragment: null` is a depth-only pipeline. A target is
  `rgba8unorm` unless named; depth compares `'less'` and writes; a primitive is a triangle list,
  counter-clockwise, not culled. A pass clears colour to transparent black and depth to 1, which
  a reversed projection sets to 0. A pass stores every attachment unless it says `store: 'discard'`. The stencil of a depth attachment clears to 0 and follows the depth aspect. A pass's viewport and scissor are the whole attachment, its
  depth range is 0 to 1 and its blend constant is `[0, 0, 0, 0]`, unless its calls set them. A stencil test is `'always'` and
  `'keep'` with full masks, a depth bias is 0, and a sample mask is all ones. A stencil reference is
  0 at each pass start. A draw's `indices` are a typed array, uploaded at the draw; a
  `Buffer<u32>` (§65), uploaded on its first use and bound as it is after; or the host's buffer
  with its format. Its `vertices` are a typed array, a `Buffer<f32>`, `Buffer<i32>` or
  `Buffer<u32>`, or the host's buffer, by the same rule (change 0053; change 0138, Amendment A11,
  Q3). A `Buffer` of any other element there is a `TypeError` naming the field:

  ```ts
  const depth = device.texture({ size: [width, height], format: 'depth24plus' });
  const sky = await device.load(skyProgram).render({
    targets: [format],
    depth: { format: 'depth24plus', compare: 'always', write: false }, // drawn behind everything
  });
  const mesh = await device.load(meshProgram).render({
    targets: [format],
    depth: { format: 'depth24plus' }, // compares 'less' and writes
    primitive: { cullMode: 'back' },
  });

  const frame = device.frame();
  frame.pass({ color: [context], depth }, (pass) => {
    pass.draw(sky, { view }, { count: 3 }); // a full-screen triangle: no vertex buffer
    pass.draw(mesh, { view, model }, { count: indices.length, vertices, indices });
  });
  await frame.submit();
  ```
- **Where a draw starts (change 0188).** A `Geometry` of a direct draw takes four optional
  whole numbers, each 0 when omitted. `firstVertex` is the vertex of `vertices` where a draw
  without `indices` starts, counted in vertices of the vertex entry's layout. `firstIndex` is the
  index of `indices` where an indexed draw starts, counted in indices. `baseVertex` is a whole
  number from -2147483648 to 2147483647 that an indexed draw adds to each index it reads.
  `firstInstance` is the instance number of the first instance. `instance_index` is
  `firstInstance + j`, `vertex_index` is `firstVertex + k` or the index plus `baseVertex`, and
  an attribute is read at that vertex, on WebGPU, on WebGL2 and on the CPU tier. A pooled buffer
  holds many meshes, and a draw names its slice:

  ```ts
  pass.draw(rocks, bindings, {
    vertices: pool,
    count: 3 * tile.triangles,
    firstVertex: tile.firstVertex,
    firstInstance: tile.instance,
  });
  ```

  `draw()` refuses with a `TypeError`, before it records:

  - a member that is not a whole number in its range;
  - `firstVertex` with `indices`;
  - `firstIndex` or `baseVertex` without `indices`;
  - a slice that passes the end of a typed array or a `Buffer`, whose length the runtime knows.

  A host `GPUBuffer` or `WebGLBuffer` is not checked. Nothing checks the `vertices` of an indexed
  draw against its largest index.

  On WebGL2, three more cases apply:

  - `draw()` refuses a `firstVertex` above 2147483647.
  - `firstInstance` reaches a vertex entry through the uniform `typeshade_first_instance`. The
    GLSL backend declares it where the entry reads `instance_index`.
  - A program whose vertex entry reads `instance_index` and lacks the uniform refuses a
    `firstInstance` other than 0 when the frame runs. A program that does not read it ignores
    the value.

  `baseVertex` on WebGL2 calls `WEBGL_draw_instanced_base_vertex_base_instance` where the context
  has it. Without it, WebGL2 draws a rebased copy of the indices. The CPU tier reads the indices
  itself. The rebased copy, the CPU tier and the flat-input path refuse an index plus `baseVertex`
  below 0 when the pass runs. They use the text `geometry.baseVertex ${n} gives the index ${i} a
  value below 0.` The flat-input path is the one without `WEBGL_provoking_vertex`, and it turns
  the indices also when the extension exists. With the extension and no flat-input path, the
  driver owns an index below 0. Rule 11.11 holds the rule. An indirect record gives the same
  four members (next item).
- **A draw that reads its counts from a record (change 0185).** A `Geometry` may give
  `{ indirect, offset? }` in place of `count` and `instances`. `indirect` is a `Buffer<u32>` that
  holds one draw record, and `offset` is the element of `indirect` where the record starts (0 when
  omitted). `offset` counts elements, not bytes, as in change 0075. A compute entry of the same
  frame can write the record, and the pass reads it after that dispatch, with no read between them:

  ```ts
  frame.dispatch(cull, { clusters, view, record }, groups);
  frame.pass(targets, (pass) => pass.draw(rocks, bindings, { indirect: record }));
  await frame.submit();
  ```

  The record has the layout of WebGPU. It is four `u32` elements, or five when `indices` is given:

  | Element | Without `indices` | With `indices`       |
  | ------- | ----------------- | -------------------- |
  | 0       | vertex count      | index count          |
  | 1       | instance count    | instance count       |
  | 2       | first vertex      | first index          |
  | 3       | first instance    | base vertex (signed) |
  | 4       |                   | first instance       |

  The base vertex is an `i32` that a `Buffer<u32>` holds as its two's-complement bits: the host
  writes -1 as `0xffffffff`. A record with a vertex count or an instance count of 0 draws nothing, after the same refusals as a direct draw with those numbers.
  `vertices` and `indices` are the same members as in a direct draw. A `Geometry` with `indirect`
  takes none of `count`, `instances`, `firstVertex`, `firstIndex`, `baseVertex` or `firstInstance`:
  the record holds them. The type of `Geometry` refuses the mix.

  `draw()` refuses with a `TypeError`, before it records:

  - `indirect` with `count`, `instances` or one of the four offsets of a direct draw:
    `the geometry gives indirect and ${key}. An indirect draw reads its counts from the record.`
  - an `indirect` that is not a `Buffer<u32>`:
    `geometry.indirect takes a Buffer<u32>. Got ${value}.` or `Got a Buffer of ${element}.`
  - a `Buffer` of another owner: `geometry.indirect belongs to ${a}, and a draw of ${b} takes the
    Buffers of ${b}.` A `Device` takes the `Buffer`s of `device.array()`, and the default
    owner takes those of `array()`.
  - a disposed `Buffer`: `geometry.indirect: this Buffer was disposed; make a new one with array().`
  - an `offset` that is not a whole number of 0 or more:
    `geometry.offset takes a whole number of elements. Got ${value}.`
  - a record that passes the end of the `Buffer`:
    `geometry.offset ${offset}: the record takes ${n} elements, and the Buffer has ${length}.`
  - a record `Buffer` that the same draw binds as a storage `Buffer` that its fragment entry writes:
    `geometry.indirect is also binding "${name}". WebGPU cannot read a record from a buffer that the
    same draw binds as storage, so pass another Buffer.` A read-only storage or uniform binding of
    the same `Buffer` is not refused. Another draw of the same pass that binds the record as
    `read_write` storage is a WebGPU validation error that this check does not see.

  `draw()` does not read the contents of the record. What each tier does with them:

  - **WebGPU** records `drawIndirect` or `drawIndexedIndirect` on the resident `GPUBuffer` of the
    `Buffer`, with the byte offset 4 × `offset`. The GPU reads the record, and nothing comes back to
    the host. A `Buffer` that an earlier `frame.dispatch` wrote is the same `GPUBuffer`, and the draw
    does not upload over it. A host copy that is newer goes to the device with `queue.writeBuffer`
    when `draw()` records. So a host `set()` between `draw()` and `submit()` is not seen. A record
    whose first instance is not 0 needs the device feature `indirect-first-instance`, which
    `createDevice({ features: ['indirect-first-instance'] })` requests. A device without it draws
    nothing for that record. WebGPU gives the host no way to see the record, so the runtime cannot
    say so. This is a divergence between devices of WebGPU. The row `draw-indirect-first-instance` of
    `hostDeterminism` lists it (§38, change 0193). What a record whose
    counts pass the vertex buffer or the index buffer does on WebGPU is not measured yet.
  - **The CPU tier** calls the same two members of its RHI. `draw()` writes the host copy into one
    buffer of the `Buffer`, as WebGPU does, so the CPU tier matches WebGPU: a host `set()` between
    `draw()` and `submit()` is not seen. It draws the first vertex, first index, base vertex and first instance of the record.
    It refuses the counts past the vertex buffer or the index buffer when the pass runs, with the
    text of the CPU tier for a direct draw, for example `The indexed draw reads 3 indices from 4,
    past the index buffer's 6.` The pool rounds up the size of its buffer, so a slice of an index
    buffer that passes the end by less than the rounding is not seen.
  - **WebGL2** takes the host copy of the `Buffer` when `draw()` records, and then draws, when the
    pass runs, as the direct draw does with the same numbers: the same uniform for the first
    instance, the same extension or rebased copy of the indices for the base vertex, and the same
    refusals. A host `set()` between `draw()` and `submit()` is not seen. A `Buffer` that a call
    writes before the draw (a `frame.dispatch` of the same frame, or a call that has not run) is
    read when the pass runs, after that call brings the host copy up to date. When a pass program
    wrote the record, the copy comes from a read of pixels, which waits for the GPU. So the draw
    keeps its meaning and loses the gain. A record whose counts pass the buffers is
    refused when the pass runs: `the record asks for ${n} ${what}, and the ${buffer} has ${length}.`
    `${n}` is the end of the range (the first vertex or first index plus the count), `${what}` is
    `vertices` or `indices`, `${buffer}` is `vertex buffer` or `index buffer`, and the length counts
    elements of the buffer that the pass binds: the `Buffer` as the last `draw()` that reads it
    recorded it.

  The order of a host write and the draw is the same on the three tiers for a `Buffer` that the host
  alone writes. A draw sees every such `Buffer` that it reads, the record included, as the host held
  it when `draw()` recorded. A host `set()` between `draw()` and `submit()` is not seen by that draw.
  Two cases keep the read when the pass runs on WebGL2, and a host `set()` is seen in them: a
  `Buffer` that a call of the same frame writes before the draw (the draw sees what that call
  wrote), and a `set()` that waits behind queued calls. In the other cases that make WebGL2 read
  when the pass runs (a call wrote the `Buffer` and `read()` has not brought it back, or its newest
  contents are on the device) `set()` throws, so no host write reaches the draw. Draws that read
  one `Buffer` share one copy of it on the three tiers: when a `set()` comes between two `draw()`
  calls, in one pass or in two frames, and the frame of the first call is not submitted before the
  second call, both draws show the later copy. This holds for the record
  too: WebGPU and the CPU tier share one device buffer of it, and WebGL2 shares one host copy of it.
  When the later `set()` changes the length of the record, WebGL2 refuses an earlier draw that
  reads past the new length when the pass runs, and the CPU tier gives that draw the old buffer.
  The CPU tier takes no other resident `Buffer` yet: a vertex, index or binding `Buffer` of a draw on
  the CPU tier throws (V2 of the I2 record of change 0185). The escape hatch `RenderPipeline.draw` takes the same `Geometry`, with and
  without `host.encoder`. This form has no run of records in one call, and it takes no host
  `GPUBuffer` as `indirect`: `RenderPass.raw` (Rule 11.17) is the escape hatch.
- **The console.** `load(m, { console: true })` selects `m.console` or `m.variants.console` without
  an emitter or IR. Only `m.console` enables recording by default; an optional variant remains
  quiet. `console: false` disables recording in either form. A program loaded to record binds a console buffer for each dispatch and draw, and
  the submit reads it back: each event reaches `createDevice({ console: sink })`, or is printed
  on the host's console, with a warning for the calls the buffer had no room for (`'print'`, the
  default). `frame.submit()` and `device.submit(…)` resolve to what those buffers held,
  `{ console: [{ entry, lines, dropped }, …] }`: a row for each dispatch and draw that recorded,
  in the order they were recorded, with its entry (a draw's is its fragment entry), the lines the
  buffer kept, one for each `console.*` call whether it was printed or handed to the sink, and
  the calls that did not fit its `consoleBytes`. A submit that recorded nothing resolves to no
  rows. A runtime given a sink prints nothing, the warning included: the host that takes the
  lines takes the count.

  ```ts
  const device = await createDevice({ console: (event) => captured.push(event) });
  // …
  const { console: buffers } = await frame.submit();
  for (const { entry, lines, dropped } of buffers)
    status.textContent = `${entry}: ${lines} lines kept, ${dropped} dropped`;
  ```

**One device for both layers.** `configure({ runtime: { device: device.native } })` puts the calls
of §64, §65 and §67 on that device. A `Device` runs its frames and its kernel calls on one device,
so a `Buffer` or a `Texture` made on either layer is used on the other; a call that takes an image
takes a device's `Texture` as it is, and a draw that falls to WebGL2 refuses one.

**Device information.** `device.info` uses the same frozen `DeviceInfo` snapshot as a device
owner (§65; change 0083, Rules 11.11 and 11.17). It describes `device.native`, including a supplied
WebGPU device or WebGL2 context. Identity remains unavailable when that object cannot report it.
It remains readable after `await device.dispose()` or device loss as historical information. Native
handles remain on the documented escape hatches; the snapshot contains none.

```ts
import { buildInfo, createDevice } from 'typeshade/runtime';

const device = await createDevice();
const information = { build: buildInfo, device: device.info };
await device.dispose(); // information still describes the device that opened
```

**A device owner.** `createDevice(options)` opens the owner of your kernel calls and entry calls
(Rule 11.8, change 0071). `createDevice({ prefer: ['webgpu',
'webgl2', 'cpu'] })` tries the tiers in order and opens on the first that does, reporting it as
`dev.tier` and each earlier tier's reason in `dev.skipped`, and the tiers after it stay the
fallback of a call it cannot run. `createDevice({ device })` takes a `GPUDevice` or a WebGL2 context you have, and never destroys it.
The two are exclusive. `dev.limits` is the device's limits, as `device.limits` is, and empty on a tier with none.
`dev.lost` resolves with `{ reason, message }` when the browser invalidates the WebGPU device.
`dev.wait()` resolves when the device has completed every plan submitted so far
(`queue.onSubmittedWorkDone()` on WebGPU). `createDevice({ timeBudgetMs })` sets the time one
chunk of a long kernel may take, 250 ms by default, which `dev.timeBudgetMs` reports (change 0074).
`dev.chunkSize(key, max, min)` sizes the next chunk of `key` under it, and `dev.chunkRates` holds
what the device measured of each key, as `ChunkRate` rows (§65). `dev.dispose()` waits for the
plans in flight. It lands what a call of the device wrote into each exported storage array, and
drops the device's copy of it (§64). Then it destroys every array the device holds, each once, and
the WebGPU device it requested; a `GPUDevice` or a WebGL2 context you handed in is left as it is, and a
use after `dispose()` is a `TypeError`. Two devices in one context are independent: each has its tier, its arrays, its pool
and its plans, so two libraries built on the call layer share a page. `configure()` and `fuse()`
describe the default owner. An ordinary kernel, compute-entry or draw call selects the unique
owner of its `Buffer`s and device-created textures, including an indirect
workgroup count (§67). A kernel call or an entry call also selects the owner of its `Buffer`s.
Without an owned resource, a kernel call or an entry call uses the device in use, or the default
owner when no device is in use (§64, the default device). A draw, and a call of `fuse()`, use the
default owner (deviation D-h of change 0138, open).
Disposal waits for captured calls; new calls after disposal starts are refused.

**Instance requirements.** Set custom WebGPU requirements when opening an owner (change 0085):

```ts
const dev = await createDevice({
  prefer: ['webgpu'],
  limits: { maxStorageBufferBindingSize: 256 * 1024 * 1024 },
  features: ['shader-f16'],
});
```

Requirements are copied before any adapter request. They neither inherit nor change `configure()`'s settings.
An unavailable requirement refuses a preference that lists WebGPU alone. With later tiers allowed, the owner
records the reason in `dev.skipped` and tries them; CPU and WebGL2 have no WebGPU capabilities.
When passing `device`, the supplied device must already enable the requested features
and limits. Missing capabilities throw `TypeError` without requesting another adapter or destroying the host's device.
`dev.info.webgpu` reports enabled features and limits, rather than everything its adapter supports.
Use `configure()` for the default owner; its existing late-change refusals remain.

**Optional recording.** A normal build retains the recorded variant for reachable calls without
enabling it. The host can turn recording on for one loaded program:

```ts
import { createDevice } from 'typeshade/runtime';

const device = await createDevice();
const program = device.load(brick, { console: true });
```

`packModule(m, { console: 'never' })` and `typeshade({ console: 'never' })` explicitly strip that
variant. Boolean pack options keep enabled (`true`) and disabled (`false`) defaults.
Adding `variants` kept schema 2: a schema-2 reader ignored it and ran the ordinary shader. A
schema-2 reader refuses a schema-3 manifest, as every reader refuses a schema it does not know.
Selecting a variant changes neither the manifest nor the next load's default.

**The load-time emitter.** A stripped or historical manifest can instead retain portable IR.
`typeshade/emit` exports `repack(manifest,
{ console })`, which emits the manifest again from the portable IR it carries, and the runtime
takes it as a plug-in, so a host that does not pass it ships no emitter:

```ts
import { createDevice } from 'typeshade/runtime';
import { repack } from 'typeshade/emit';

const device = await createDevice({ emit: repack });
const program = device.load(brick, { console: true }); // recorded, though the build did not record
```

- The manifest carries its IR only when asked, `packModule(m, { ir: true })` or
  `typeshade({ ir: true })` (§64). Emitted again, the IR gives the manifest the build would have
  written, byte for byte, for every example, under the options it was packed under: the `emit` it
  records, so a program packed at another level, with other `parens` or the `'integer'` flavor is
  emitted again as it was, and the recorded variant a load adds agrees with its bindings. A plugin
  is a function, which a manifest cannot record, so a manifest with plugins has no IR.
- Only the package version that wrote the IR reads it: the IR is not a stable format. `repack`
  refuses another version's IR and a manifest with none, naming what to do; a manifest from
  another version still loads from the text it carries.
- `load(m, { console: true })` of a manifest with neither recorded variant records through the
  emitter when it carries IR, and otherwise is refused with the remedy.
- The emitter carries the IR, the WGSL and GLSL writers, the console lowering and the manifest
  builder, and no file of the front end and no `typescript` (Rule 11.11): about 91 KB gzipped,
  held to its budget in CI. The writers' rename of a function named like a builtin (§10) and the
  two lists of names it reads are about 2 KB of that.

**The fuse scope.** `device.fuse()` includes its recorder and needs no registration import (change 0085, Rule 11.11). The body runs synchronously. Its queued plan loads a package-owned executor automatically. `typeshade/fuse` retains the named `fuse` API for default-owner scopes and the types `FuseScope` and `FuseReport` (§71); existing registration-only imports remain accepted. The package root and `typeshade/runtime` export no named `fuse`. Production bundlers may create a deferred local chunk or inline the executor. Deploy every emitted asset for offline use and strict CSP. No compiler, external package, `eval` or `Function` is added to these assets; CI checks each chunk and records initial and aggregate sizes separately.

**A device's frames (change 0174, milestone 1).** A `Device` that `createDevice()` returns has the
members of a program runtime: `device.load(manifest)`, `device.texture(options)`,
`device.sampler(options)`, `device.frame()` and `device.submit(...encoders)`, and `device.native`,
the `GPUDevice`, the `WebGL2RenderingContext` or `null` on the CPU tier. `createDevice` takes
`programs`, `console`, `consoleBytes` and `emit` for the frames and the `submit` of the Device. A
frame, a pass and a draw are as the program runtime has them. They are a transitional layer.

```ts
import { createDevice } from 'typeshade/runtime';
import scene from './scene.shade.ts';

const device = await createDevice({ prefer: ['webgpu'], programs: [scene] });
const program = device.load(scene);
const step = await program.compute('step');
const particles = device.array(new Float32Array(1024 * 4));
const frame = device.frame();
frame.dispatch(step, { params: { dt: 0.016 }, particles }, 16);
await frame.submit();
await device.dispose();
```

- A texture of the device serves a kernel call and a frame on each tier. On the CPU and WebGL2
  tiers a kernel call reads the texture through the CPU tier's memory and writes a storage
  texture back.
- `device.texture` takes a size of two numbers or three, `dimension` and `sampleCount`. A format
  that only the CPU tier's memory holds stays a texture of kernel calls. On the CPU tier a
  format that only the frame backend holds (`r8unorm`, `rg8unorm`, `rgba16float` and the depth
  formats) is now accepted, and a kernel call on it is refused.
- A frame binds a `Buffer` of the default owner and of the device. On the CPU tier it refuses a
  `Buffer`, a texture or sampler binding and a colour target the backend does not hold with a
  "not supported yet" sentence.
- `device.dispose()` waits for each frame whose `submit()` has not settled, then releases the
  frame layer. A use after it, of the device, a program, a pipeline or a frame, is a `TypeError`.
- `createDevice({ device })` takes a WebGL2 context (milestone 2). The frames, textures and kernel calls
  of that device run on it, and `dispose()` never destroys it. `limits` or `features` with it, and a
  context that is already lost, are a `TypeError`. `device.lost` resolves when the context is lost,
  and a lost device stays lost: a restored context does not revive it, its kernel calls take the CPU
  tier, and its textures, samplers and frames are a `TypeError`; make a new device on the restored
  context. A kernel call and a compute entry call set the WebGL2 state they depend on (scissor, rasterizer discard, colour
  mask, depth, stencil, blend, cull, the pixel-store state, the pixel buffers, the vertex array and
  the sampler units), and a frame pass, a texture upload and a read-back set the pixel state; none
  restores the host's state afterwards.

The runtime runs on WebGPU and on WebGL2 (change 0054); the CPU tier stays the call layer's (§67).

## 70. Objects, passed as JavaScript passes them

An object has the identity a JavaScript object has (Rule 8.8, change 0142). An object is a
struct, an instance of a class or an array, with a size or with none. A number, a `bool`, a
vector and a matrix are values, as a JavaScript primitive is. The author writes no qualifier:
`@inout` and `@out` are removed. Rule 7.2 records the other differences from JavaScript, and
they stay.

**A function that writes its object parameter changes the caller's object.** A function of the
file or of a namespace writes a field or an element of its parameter, calls `push` or `fill` on
it, calls a method that writes its object, or hands it to a parameter that another function
writes. The compiler reads that from the function (`isWrittenObjectParameter`) and passes the caller's place.
WGSL takes a pointer, `advance(&rays[id.x], 2.0)`. GLSL ES 3.00 takes an `inout` parameter, or, for a module
variable or a moved local (§26), a copy of the function that writes it by its name. The
author writes neither mark, and no `*` or `&`. A field is reached as `r.origin`, the way a
method reaches `this.origin` (§26).

**A function gives a value back.** A parameter that is a number, a `bool`, a vector or a matrix
is a value. An assignment to it changes the function's own copy, as in JavaScript, and a write
through it is `TS8018`. A function that computes one value returns it. A function that computes
two returns a list, and the caller takes the list apart with a list assignment,
`[a, b] = f(a, b)`. `[p, q] = [q, p]` swaps two names.

```ts
"use typeshade";

class Ray {
  origin: vec3;
  dir: vec3;
}
declare const rays: storage<array<Ray>, "read_write">;

function order(lo: f32, hi: f32): [f32, f32] {
  return lo > hi ? [hi, lo] : [lo, hi];
}

function advance(r: Ray, t: f32): void {
  r.origin = r.origin + r.dir * t;
}

function scaleBoth(xs: array<f32, 2>, k: f32): void {
  const scale = (): void => {
    xs[0] = xs[0] * k;
    xs[1] = xs[1] * k;
  };
  scale();
}

@compute([64, 1, 1])
export function main(id: builtin<"global_invocation_id">): void {
  let x: f32 = 2.;
  let y: f32 = 1.;
  [x, y] = order(x, y); // x is 1., y is 2.
  advance(rays[id.x], 2.); // the storage element itself
  let w: array<f32, 2> = [x, y];
  scaleBoth(w, 3.); // w is [3., 6.]
}
```

A list assignment evaluates its list once, and reads each element just before it stores it, as
JavaScript does: `[ga[1], ga[0]] = ga` puts the first element in both places. A list assignment takes a name, a field or an element at each place. A rest element, a hole and
a default are `TS8018`: `A list assignment takes a name, a field or an element at each place:
no rest element, no hole and no default. Write one assignment for that place.` A `const` among
the names is `TS8005`.

A write through a number or a vector parameter is `TS8018`, and its sentence says how to change
the caller's value: `Cannot write through parameter "v" — parameters are not writable. Use a
local or storage. To change the caller's value, return it, and write [a, b] = f(a, b) for more
than one.`

**A qualifier is refused with the edit.** A parameter that still writes `@inout` or `@out` is
`TS8073`, once, at the decorator, in the compiler and in the editor, with no TS1206 beside it.
For an object parameter: `"@inout" was removed (change 0142): an object parameter is the
caller's object with no mark. Delete "@inout".` For a number, a `bool`, a vector or a matrix:
`"@inout" was removed (change 0142): a number, a bool, a vector and a matrix are values. Return
the value, and write [a, b] = f(a, b) for more than one.` The type forms `inout<T>` and `out<T>`
are `TS8028` with the removal sentence (§7). The compiler lowers a refused object parameter as
one with no qualifier. `typeshade migrate` deletes the qualifier from an object parameter and
reports a value parameter, which the author writes again by hand.

**The rules that went with them.** The value reading of an array parameter with no
size, and the refusal of its lost writes, are removed: a write to an array parameter is a write to the caller's array, and nothing
is lost. The zero fill of an `@out` array is removed: a kernel function that the host calls
writes the host's array in place, and nothing is zeroed first (§65). `TS8075` keeps one rule,
a local read before it is assigned on every path (Rule 7.6). A call assigns no local.

**A parameter assigned whole.** `p = new P()` makes `p` a local, and the caller's object does not
change. After a write to the caller's object through `p`, the assignment is `TS8099`: `"p" is
assigned another object here, after a write to the object it named until now. A name that stops
naming the caller's object part of the way through is not supported yet (change 0142, stage 2).
Declare a local for the other object.` A loop name, `for (let p of ps)`, follows the same rule.

**A loop that changes its array.** `for (const e of xs)` reads `xs` once, as JavaScript does,
and names each element as the loop finds it. An index in the array's place that is no literal,
`for (const p of hs[k].ps)`, is read once before the first turn. A body that assigns the array
or a holder of it (`xs = …`, `h.ps = …` in a loop over `h.ps`) is `TS8099`, not supported yet
(change 0142, stage 2). Over objects, so is a body that puts another object at an element
(`xs[k] = new P()`), or that hands the array to a function or a method that writes it. The
sentence names the loop over the indexes to write in its place. A loop name over objects that
may be absent (`array<P | undefined, N>`) is a copy of the element, and a body that writes the
array or the element is `TS8099`.

**A second name.** An object that has two names is one object, as in JavaScript. The compiler
never compiles a program to a copy that JavaScript would not make. Six rules keep that
(change 0142, Amendments A3 and A4; Rule 8.8). Rules 1 to 5 read one function. Rule 6 reads the
whole program. A refusal is `TS8099`, not supported yet, unless a rule names another code. The
snippets below use these types:

```ts
class P { x: f32 = 0.; y: f32 = 0.; }
class B { c: P = new P(); }
function id(p: P): P { return p; }
function pick(p: P, q: P): P { return q.x > p.x ? q : p; }
function mk(v: f32): P { const p = new P(); p.x = v; return p; }
```

1. **A second name is the same place.** `const q = p`, `let q = p`, `const q = ps[i]`,
   `const q = h.c`, `for (const q of ps)` and `let b = f(a)`, where every `return` of `f` names
   one parameter, make `q` a name of that place. The compiler makes no copy. It reads an index
   in the place once, where the name is declared, so `q` stays the place when the index
   changes. A second name that is assigned whole later, or that a function inside the body
   uses, is `TS8099`.

```ts
// rule 1: accepted. `q` is `ps[1]`, and `i` is read once, where `q` is declared.
export function f(): f32 {
  const ps: array<P, 2> = [new P(), new P()];
  let i = 1;
  const q = ps[i];
  i = 0;
  q.x = 9.;
  return ps[1].x; // 9., as in JavaScript
}
```

2. **A store is a move.** A statement that puts an object that has a name into another holder
   is accepted only where the object is a local of the function that the function does not use
   after the statement. The holder is then the only name of the object. The statements are
   `xs[i] = p`, `h.c = p`, `[p, …]`, `{ c: p }`, `new B(p)`, `xs.push(p)`, and `q = p` for a `q`
   that exists. Every other such statement is `TS8099`, and so is `xs.fill(v)` of a new object,
   which makes every element one object. The sentence for a local that is used after the store
   says `"a" is stored in a second place here, and it is used after that`. For a value that is no
   local it says `"xs[1]" already has a name, and this statement gives it a second place`.

```ts
// rule 2: accepted. `a` is a local that the function does not use after the store.
export function f(): f32 {
  const a = new P();
  a.x = 3.;
  const xs: array<P, 2> = [new P(), new P()];
  xs[1] = a;
  return xs[1].x;
}
```

```ts
// TS8099: rule 2. The function uses `a` after the store: read `a` first, or store it last.
export function f(): f32 {
  const a = new P();
  const xs: array<P, 2> = [new P(), new P()];
  xs[0] = a;
  return a.x + xs[0].x;
}
```

```ts
// TS8099: rule 2. `xs[1]` already has a name.
export function f(): f32 {
  const xs: array<P, 2> = [new P(), new P()];
  xs[0] = xs[1];
  return xs[0].x;
}
```

3. **A new object is one the source shows to be new.** The forms are `new`, an object literal,
   an array literal, `structuredClone(v)` of a struct that is no class, `xs.slice()` and
   `xs.map(f)` of values, and a call of a function of the file whose every `return` gives an
   object that the function built and stored nowhere else. A store of a new object is no
   refusal. A call of a function that may give back an object that has a name is no new object.

```ts
// accepted: rule 3. `mk(3.)` builds its result and stores it nowhere else.
export function f(): f32 {
  const xs: array<P, 2> = [new P(), new P()];
  xs[0] = mk(3.);
  return xs[0].x;
}
```

```ts
// TS8099: rule 3. `id(a)` gives back its argument, so it is no new object.
export function f(): f32 {
  const a = new P();
  const b = new B();
  b.c = id(a);
  return b.c.x;
}
```

4. **The result of any other call may be an object that has a name.** A `const` may take it
   where the function, after that declaration, writes no object and only reads the `const`. A
   `let`, and a `const` where the function writes an object after the declaration, is `TS8099`:
   `"c" would name an object that "pick(a, b)" gives back, which may already have a name, and the
   function writes an object after that`. A call that is read directly, `pick(a, b).x`, is no
   declaration and no refusal.

```ts
// accepted: rule 4. The function writes no object after the declaration.
export function f(): f32 {
  const a = new P();
  const b = new P();
  b.x = 2.;
  const c = pick(a, b);
  return c.x;
}
```

```ts
// TS8099: rule 4. The function writes an object after the declaration.
export function f(): f32 {
  const a = new P();
  const b = new P();
  const c = pick(a, b);
  c.x = 1.;
  return a.x;
}
```

5. **A place that a second name names stays that place while the name is read.** A statement
   that assigns the place, or a holder of it, is `TS8099` where the function reads the name after
   it, or in a loop that holds the statement. The sentence says `"q" names "ps[0]", and this
   statement puts another object there while "q" is still used`. The right side of such a
   statement is read before the place is assigned, so `ps[i] = { x: p.x + 1., y: p.y }` is no
   refusal for `const p = ps[i]`.

```ts
// TS8099: rule 5. `q` is read after the statement that puts another object at `ps[0]`.
export function f(): f32 {
  const ps: array<P, 2> = [new P(), new P()];
  const q = ps[0];
  ps[0] = new P();
  return q.x;
}
```

6. **An object of a type that the program never writes is a copy.** No write shows through a
   second name of such an object, and `===` between objects is `TS8003`, so a copy and the
   object cannot be told apart. A store of such an object (rule 2), a name for such an object
   that a call or a conditional gives (rule 4) and a `let` second name that is assigned whole
   later (rule 1) are accepted, and the compiler makes a copy. A struct or an array type is
   written where a store, an atomic or a texture store reaches a field or an element through a
   value of that type: `r.a.b[i].c = v` writes the types of `r`, `r.a`, `r.a.b` and `r.a.b[i]`.
   A type is never written where it and every struct and array type inside it are not. A
   constructor's own stores to `this` build the object and do not count. The compiler reads the
   whole program by type and not by name, and it reports a refusal that rule 6 can lift only
   where the type is written. One write of a type loses rule 6 for every object of that type.
   Rule 6 lifts no other refusal: rule 5, a parameter or a loop name assigned whole after a
   write, `TS8074`, `xs.slice()` of objects and `structuredClone` of a class instance stay.

```ts
// accepted: rule 6. Nothing in the program writes a `Ship` or a `Details`.
class Ship { x: f32 = 0.; }
class Details { ship: Ship; constructor(ship: Ship) { this.ship = ship; } }
class Scene {
  ship: Ship = new Ship();
  details: Details;
  constructor() { this.details = new Details(this.ship); }
}
export function f(): f32 {
  const s = new Scene();
  return s.details.ship.x + s.ship.x;
}
```

```ts
// TS8099: rule 6 does not apply. `drift` writes a `Ship`, so the store is refused again.
class Ship { x: f32 = 0.; }
class Details { ship: Ship; constructor(ship: Ship) { this.ship = ship; } }
class Scene {
  ship: Ship = new Ship();
  details: Details;
  constructor() { this.details = new Details(this.ship); }
}
function drift(s: Ship): void { s.x += 1.; }
export function f(): f32 {
  const s = new Scene();
  return s.details.ship.x + s.ship.x;
}
```

**Three programs that changed with Amendment A3.** The first program is accepted before and
after: it reads an element, then puts a new object in its place. The second was accepted before
and is refused now, by rule 2, because the object is read after it is stored. The third was
refused before and is accepted now, by rule 1, because a name of an element writes the element.

```ts
// accepted: example 1. `p` is read before the new object is put in its place.
export function f(): f32 {
  const ps: array<P, 2> = [new P(), new P()];
  ps[0].x = 2.;
  ps[0].y = 3.;
  const i = 0;
  const p = ps[i];
  ps[i] = { x: p.x + p.y * 2., y: p.y };
  return ps[0].x * 10. + ps[0].y; // 83.
}
```

```ts
// accepted: example 3. A name of an element writes the element.
export function f(): f32 {
  const ps: array<P, 2> = [new P(), new P()];
  const i = 1;
  const p = ps[i];
  p.x = 9.;
  return ps[i].x; // 9., as in JavaScript
}
```

Example 2 is the second snippet of rule 2 above.

**A copy.** The language adds no copy construct. A copy is a name JavaScript has:

| Written | Gives | Section |
| --- | --- | --- |
| `xs.slice()` with no argument, on numbers or vectors | a new array | §63 |
| `structuredClone(v)` of a struct that is no class, or of an array with a size | a deep copy | §10 |
| `{ ...p }` of a struct with no object field | a new object | §16 |
| `[...xs]` alone | `TS8013`; the sentence ends `…, or xs.slice() for a copy of the whole array.` | §18 |
| `new P(p.x, p.y)`, or a `clone()` the class writes | a new instance | §26 |

Two forms are `TS8099`, not supported yet (change 0142, stage 3): `structuredClone` of an
instance of a class, and `xs.slice()` of an array of objects. Each sentence says what to write
instead: build an instance with `new`, or build the new array in a loop.

**What the argument may be.** Any object: a `let`, a `const` that built its value or names a place, a module
variable, an element of a `read_write` storage binding, a field or an element of one of those, a
parameter handed on as itself, `this` where a method may write it, or a value nothing holds,
`advance(new Ray(), 1.)`, which only the callee sees. Refused as `TS8073`, with the edit:

- a read-only resource, a `uniform<T>` or a `storage<T>` with no `"read_write"`:
  `"bump" writes its parameter "p", the caller's object (p: Cell), and "src" is a read-only
  resource. Write "declare const src: storage<array<Cell>, "read_write">" to write to it.`
- an expression that may be an object that has a name, handed to a parameter that the callee
  writes, `nudge(pick(a, a))`: `"nudge" writes its parameter "p", and "pick(a, a)" may be an
  object that already has a name. Passing it on from an expression is not supported yet
  (change 0142, stage 2): name it first, const r = pick(a, a), and pass r.` A `const` of a call
  of a function whose every `return` names one parameter is the same place (rule 1), so
  `const r = id(a)` and `nudge(r)` is accepted.

**What each target writes.** The IR marks the parameter as one the callee writes through,
which is what a method that changes its object already is, and each target spells it its own
way:

| | WGSL | GLSL ES 3.00 | CPU (oracle, generated code, debugger) |
| --- | --- | --- | --- |
| the parameter | `r: ptr<function, Ray>`; `r: ptr<storage, Ray, read_write>` for a storage element | `inout Ray r` | a copy in |
| a read and a write in the body | `(*r).origin = …` | `r.origin = …` | the copy |
| the call | `advance(&rays[id.x], 2.0)` | `advance(r, 2.0)` | stored back into the place on return |

A function whose calls pass places in more than one address space is compiled once for each on
WGSL, as a method is. A reference to a storage element or to a field or element of a local
relies on WGSL's `unrestricted_pointer_parameters`, which Chromium's WebGPU lists.

**The place is fixed when the call is made.** `f(xs[i], i)` where `f` sets `i` and then writes
through the first parameter writes `xs` at the old `i`: WGSL takes `&xs[i]` once, and the CPU
paths resolve the place once and store back into it. A call that writes a variable, written in
an argument after that variable is handed to a written parameter, runs first (Rule 7.9), so
every target reads the write through the reference.

**One call, one name for an object it writes.** In JavaScript, `f(a, a)` is one object under two
names. Stage 1 refuses it where a target could disagree. One call must not take two arguments
whose places share a root, the local, module variable or binding they are reached through, when
the callee writes either. It must not take a module variable or a binding that the callee also
reads or writes by its name, when either side is written. A method's object and a variable a
local function writes count. Each is `TS8074`, which names the variable and says "not supported
yet (change 0142, stage 2)":

```ts
swapV(x, x); // TS8074: one object twice
swapV(o.a, o.b); // TS8074: two fields of one variable
addUp(o.a, o.b); // fine when addUp only reads both
```

`TS8074` has no reason in a target's limit once stage 2 lands (change 0142, decision 7). It is
WGSL's alias analysis, measured on Tint (`invalid aliased pointer argument`) with the neighbours
it accepts. GLSL ES 3.00 copies an `inout` argument in at the call and out at the return in an
order it leaves undefined, so these calls are the one place two targets could disagree. A
reference lives for its call only: between calls the variable is read and written as always.
`a === b` and `a !== b` on two objects are `TS8003`, "not supported yet (change 0142, stage 2)":
`Cannot === P: whether two names are one object is not supported yet (change 0142, stage 2). To
compare what they hold, compare the fields one by one.`

**A local function captures an object.** A local function reads and writes an object parameter
of the function around it as it does any variable it captures (§14): it takes the object by
value while it only reads it, and by reference once it writes it. Inside it, the parameter is
the caller's object, handed on as itself. `scaleBoth` above is the form. WGSL hands the pointer
on, `scaleBoth_scale(xs, k)` with `xs: ptr<function, array<f32, 2>>`, and GLSL ES 3.00 the
`inout` parameter, or a copy of the function that writes a moved local (§26) by its name. The call of the local function counts the captured objects as arguments in
the check above.

**Which functions take the caller's object.** At stage 1, a function of the file or of a
namespace, a method's object (`this`, Rule 8.10) and a kernel function's array parameter. Every
other parameter is a value that the function may not write, and a write through it is `TS8018`:
a parameter of a method, a constructor, a local function or a generic function. Stage 2 gives them the caller's object (Table 2 of change 0142).

**The host.** A host call of a kernel function writes the host's array in place (§65, §67), and
`return xs` gives the same array or the same `Buffer`. A host call of a function whose struct
parameter the function writes is not supported yet (change 0142, stage 2): the host view
declares the export `never`, with the reason `parameter "c" is the caller's object, which the
function writes, and a host call of it is not supported yet (change 0142, stage 2); call it from
a function of the module`.

**Later, on the same model.** Change 0040 lists what may follow: a local reference, a read-only
reference, and a slice of an array. None of a reference stored, returned, compared or offset
follows, since no GPU target has it.

## 71. A chain of kernel calls in one dispatch: `fuse`

A host that calls several kernel functions (§65) one after another pays a submission for each call and a dispatch for each loop. `fuse` from `typeshade/fuse` (Rule 11.13, change 0058) records the calls its body makes and runs them together when the body returns. On WebGPU the calls reach the queue in one submission, and calls that follow each other become one dispatch when the compiler's facts allow it. The page runs the planner only after `import 'typeshade/fuse'` (change 0196). A page with no such import runs every scope in order, and `device.fuse()` and `device.chunk()` with it. Every array the calls write, and every result, holds the bits the calls give one after another, up to the room a single call leaves to the driver (§38).

The kernel functions are written as before. These three, in `ops.shade.ts`, are the ones the samples below call:

```ts
"use typeshade";

export function add(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}

export function mul(out: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] * b[i];
  }
}

export function relu(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = max(x[i], 0.);
  }
}
```

Use `device.fuse()` for a device owner (§69). It needs no registration import, and it runs in order until the page runs `import 'typeshade/fuse'`, which installs the planner (change 0196). The named `fuse` API remains available for default-owner arrays:

```ts
import { array } from 'typeshade/runtime';
import { fuse } from 'typeshade/fuse';
import { add, mul, relu } from './ops.shade.ts';

const [a, b, c] = [xs, ys, zs].map((v) => array(v)); // three Buffer<f32> of n elements
const out = array(new Float32Array(n));
const report = await fuse((scope) => {
  const t = scope.scratch(n);
  const u = scope.scratch(n);
  add(t, a, b);
  mul(u, t, c);
  relu(out, u);
});
report.dispatches; // 1: the three loops are one dispatch
report.submissions; // 1
const y = await out.read(); // relu((a + b) * c)
```

**The facts.** `typeshade()` and `hostFace()` include fusion facts and portable loop IR by default (change 0085).
The default holds in `vite dev` and `vite build`. `fuse: true` keeps it; `fuse: false` is an optional size override.
Each record's origin identifies its module. The runtime shares helpers by origin and function name.
`hostFace(source, { fileName, origin })` accepts an exact opaque origin, including an empty string (change 0122).
Omitting `origin` preserves `fileName`. The override leaves imports, diagnostics, watched files and generated views at their source paths.
Distinct modules that can share a fusion scope need distinct origins. The compiler does not allocate globally unique identities.
Vite's optional `originNamespace` encodes the namespace and relative module path together (§64).
With `fuse: false`, neither option adds fusion metadata. Other source metadata retains its existing paths.
For the five functions of `journeys/loop-fuse/ops.shade.ts`, the default module measures 4,289 bytes against 2,575 with `fuse: false`.
These are Bun 1.4.3 minified modules with external imports, gzipped at level 9, measured on 2026-10-23 UTC.
Facts retain the full layout, while an eligible ordinary call can use its private input layout (§65).
A scope without facts still runs in order, with calls apart. The existing report text remains:
`add and mul run as two dispatches because mul was built without typeshade({ fuse: true })`.
This also covers older generated modules without facts.
The IR is the module before the fp64 pass. A fused entry is emitted under its owner's fp64 flavor (§65):
the `_fp64` guard is bound under `'float'` and absent under `'integer'`.

**The body.** `fuse(body)` runs `body` once, and the body is synchronous. A kernel call in the body is recorded, and not run, when every array it writes is a `Buffer` of scalars (§65; change 0138, Amendment A10, slice 1). It returns the promise it returns outside a scope, which resolves once the plan has run. Keep a promise you need, and await it after `fuse` resolves: `sum = total(u)` in the body, and `await sum` after it. Or store the result into an array after the loop (§65, change 0094): `sumInto(u, sums)` leaves the sum in `sums[0]`, which stays on the device when `sums` is a `Buffer`, and the plan reads nothing back for it. A recorded call reads its arguments when the plan runs, and not when it is recorded. It may read a host array and take values. `scope.recorded` counts the calls recorded so far.

A call that cannot be recorded throws a `TypeError` that names it, since it would run before the calls recorded earlier. An entry call (§67) is recorded too, and it forms a group of its own in the plan (fact F8): no kernel call joins it and it joins none. An entry call with an indirect count, `{ indirect, offset? }` (§67, change 0075), is recorded the same way. The plan reads its counts array as a read of the call, so the call runs after the last call before it that wrote the array, and its counts can be what an earlier call of the same plan wrote. A kernel call that passes a held length, `{ array, length, offset? }` (§65, change 0094), is recorded too, and the plan reads its held length as a read and a write of the call: it runs after the last call before it that wrote the word, and a later call that reads the word sees the new length. A kernel call whose loop reads its trip count from an array (§65, change 0094) runs after the last call before it that wrote that array, as for any array it reads, so `gather(count, list, xs, out)` after a push that leaves the new length in `count` dispatches from that length, on the device, with nothing read back between the calls. A `fuse` called in the body joins the scope that is open and returns the report of that scope. A body that throws leaves nothing to run, and `fuse` rejects with its error. These are the wordings, with the names of your own call in place of `add`, `out` and `blur`:

| Refused                                   | Wording                                                                                                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a body that is not a function             | `fuse(): takes the body of the scope as a function; got the string "add".`                                                                                                   |
| an `async` body                           | `fuse(): the body is synchronous, and this one is not. A call made after an await runs outside the scope. Remove async, and await the promise that fuse() returns.`          |
| a kernel call that writes a host array    | `add(): parameter "out" is a Float32Array, and a call inside fuse() writes only a Buffer. fuse() reads nothing back. Pass array(...), or call add() outside fuse().`          |
| a call with the wrong number of arguments | `add() takes 3 arguments; got 2.`                                                                                                                                            |
| a kernel function that makes its result (§65; change 0114, S5) | `render(): returns the array it makes, "out", and a call inside fuse() that makes its result is not supported yet. Call render() outside fuse().` |
| an entry call that takes a host array (§67) | `blur(): binding "t" is a Float32Array, and a call inside fuse() takes a storage array with no size only as a Buffer. Pass array(...), or call blur() outside fuse().`      |
| an entry call that writes a host value (§67) | `blur(): binding "sink" is a Float32Array, and a call inside fuse() writes only a Buffer. fuse() reads nothing back. Pass array(...), or call blur() outside fuse().`      |
| a draw (§67)                              | `fs(): a draw cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`                                                                            |
| `read()` of a `Buffer`                    | `read(): a read of a Buffer cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`                                                              |
| `set()` of a `Buffer`                     | `set(): a set of a Buffer cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`                                                                |
| `dispose()` of a `Buffer`                 | `dispose(): the dispose of a Buffer cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`                                                      |
| any other use of the kernel queue         | `the kernel queue: a call that joins it cannot run inside fuse(), which records kernel calls only. Call it outside fuse().` Or `a call that waits on it`, in the same words. |
| the device changes while the scope runs   | `fuse(): the device changed while the scope ran.` An `Error`, which rejects `fuse`.                                                                                          |

**When the plan runs.** When the body returns, the plan runs as one item of the kernel queue, at the place `fuse` was called (Rule 11.8). The calls made before it have run. A call or a `read()` made after `fuse` was called sees what the plan wrote, whether or not the promise of `fuse` has resolved. The promise resolves to the report when the plan has run, and rejects with the first error. Every recorded call is checked before the first one runs, as a call outside a scope is (a value that does not fit, an array shorter than a loop writes, one `Buffer` as two parameters), so a call that fails its check fails the plan before any call has run. The error rejects the promise of each recorded call, and stays on each `Buffer` they write, for `read()` to throw, as the error of a failed call outside a scope does.

After all arguments validate, the plan checks content dependencies in recorded-call order before any group runs (change 0129).
An earlier approved write-only call can recover a failed handle for a later reader in the same plan.
The real error remains until the whole plan succeeds; execution does not reject that approved reader for the old error.
A still-failed read rejects every recorded promise and planned output, including independent calls inside that plan, without a partial report.
An execution failure keeps the same whole-plan boundary. Independent work outside it continues; nested scopes remain one plan.

**What fuses.** On WebGPU the plan walks the calls in the order they were made. A call joins the group before it when all of these hold against every call already in the group, and not against the last one alone. `add(t, a, b); mul(u, t, c); pairsum(out, t)` has no array in common between `mul` and `pairsum`, and `pairsum` still reads what `add` wrote at the next index. A group of several calls shares one loop dispatch; a reduction adds its fold dispatches.

- F1: the call is a kernel function that lowers (§65), carrying fusion facts (included by default unless `fuse: false`), with one loop at the top level of its body and no store into an array after it, whose range reads no element of an array, and the call passes no held length (change 0094). The loop does not scatter into an integer array, has no `continue`, and runs at least one iteration.
- F2: the loops start at the same index, run the same number of iterations and step by the same amount. The range is worked out for each call from its arguments, so a chain can fuse for one length and not for another.
- F3: an array that a call in the group wrote and the call reads is written and read at exactly the loop's counter, `out[i]` and `t[i]`. A read of `t[i - 1]` or of `t[i ^ 1]`, an element another invocation writes, and a write to `out[2 * i]`, keep the calls apart.
- F4: the call writes no array that a call in the group reads or writes. Two calls may read one array. One array has one type in a group.
- F5: the group binds each distinct array of its calls once, and one more for each variable that a reduction at its end folds. A device allows `maxStorageBuffersPerShaderStage` of them to a dispatch: the value in the device's report from `callDevice()` (§65), and 8 where the report has none. The refusal names that value. A scratch array that the entry holds as a local counts for none, and counts for one until the last call that names it has joined.
- F6: a loop that reduces (§65) can be the last call of a group, and the calls before it run as a prologue of each of its iterations. Nothing joins a group after it. A reduction alone is not fused.
- F7: the calls of a group run at one workgroup size. A call of a kernel function with `@workgroup_size([n])` (§65) sets it, and every call of a group that sets one sets the same size. A call with none takes the size of its group, which is 64 when no call sets one. A reduction runs at 256, so a call that sets a size joins it only at 256.

The facts read a method call's accesses through the object it is called on (Rule 8.29), so a chain of methods fuses as the same chain written inline: `voices[i].level()` reads `voices` at `i`, and a call that reads `voices[i + 1].level()` stands apart with `` b reads `voices[i + 1]` ``.

**What stays apart, and how the report says it.** A call that does not join the group before it starts a group of its own, and the `why` of that group says in your names which fact failed. Its words are `a and b run as two dispatches because` and a reason, where `a` is the call that the fact fails against and `b` the call that stands apart. An access is given as the compiler words it for `TS8070` (§65): the access as you wrote it, and the one-based line of its statement. These are all the reasons:

| Fact                  | The reason, after `a and b run as two dispatches because`                                         |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| F1                    | `b takes a texture` (change 0077: a texture call runs in a group of its own)                      |
| F1                    | `b pushes onto an array` (change 0078: its count, scan and store are one item of the plan)        |
| F1                    | `b takes a Map or a Set` (change 0080: its records are applied in the order of a sequential run)   |
| F1                    | `b stores into an array after its loops` (change 0094: its loops and its stores are one item)     |
| F1                    | `b pushes after a held length` (change 0094: its count, scan and store read and write the word)   |
| F1                    | `b reads its trip count from an array` (change 0094: its range entry and its loop's indirect dispatch are one item; `dispatches` counts each once, and the group's `indirect` is not set) |
| F1                    | `b was built without typeshade({ fuse: true })`                                                   |
| F1                    | `b has more than one loop`                                                                        |
| F1                    | `b scatters`                                                                                      |
| F1                    | `` b has a loop with a `continue` ``                                                              |
| F1                    | `b has a loop that runs no iteration`                                                             |
| F1 (the earlier call) | the same words about `a`, when `a` is the call that fails                                         |
| F6                    | `a reduces`                                                                                       |
| F2                    | `the trip counts differ (1000 and 999)`                                                           |
| F2                    | `the loops start at different indices (0 and 1)`                                                  |
| F2                    | `the loops step by different amounts (1 and 2)`                                                   |
| F3                    | `` b reads `t[i - 1]` (line 9) ``                                                                 |
| F3                    | `` a writes `out[2 * i]` (line 4) ``                                                              |
| F3                    | `` b reads `t` other than at its loop's counter ``, when the compiler has no words for the access |
| F4                    | `b writes an array a also writes`                                                                 |
| F4                    | `b writes an array a reads`                                                                       |
| F4                    | `they see one array as array<f32> in a and array<vec2<f32>> in b`                                 |
| F5                    | `one dispatch would bind 9 storage buffers, and the device allows 8`                              |
| F7                    | `workgroup size 64 of quad() differs from 128 of scale()`                                         |
| F7                    | `workgroup size 128 of scale() differs from the tree size 256 of total()`                         |
| the fused entry       | `the fused entry could not be built: ` and the reason                                             |

Three reasons are whole sentences, with no `a and b run as two dispatches because` before them. `WebGL2 runs the calls apart` is the reason of each group but the first on WebGL2. `b runs on the CPU, ` followed by the function's own reason (`prefix runs on the CPU, a loop of it runs on the CPU (TS8070)`) is the reason of a function that runs on the CPU. The host view's comment of that function gives a plain sentence in its place, with no code (§64). `b runs apart from a, which runs on the CPU` (or `on WebGL2`) is the reason of a call that would join a group on WebGPU after a call that ran on another tier. The first group has none of these reasons, and neither has a group on the CPU tier whose function lowers.

The last row is the fall-back. The runtime builds the entry of a group from the loop IR in the faces of its calls. When it cannot (the IR was written by another version of the compiler, one name is declared differently in two files, an iteration returns), the calls of the group run apart, and each call after the first says why.

A group that has none of the reasons above, and ran on a later tier than the plan's `tier`, says why (change 0118): `b runs on the CPU, ` or `b runs on WebGL2, `, then the reason the call layer had for each tier of the owner's policy before its own, in that order, the reasons of two tiers joined by `; `. Each reason is the one the `Error` of a call that no tier can run gives that tier (§65), without the `webgpu: ` or `webgl2: ` before it, so the same call inside a scope and outside one gives one reason for one tier. With `configure({ prefer: ['webgl2', 'cpu'] })`, the scope `add(t, a, b); mul(u, t, c); total(u)` draws `add` and `mul` on WebGL2 and runs the reduction `total` on the CPU tier, and the group of `total` says `total runs on the CPU, it runs on the CPU, loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)`. With the default tiers and no WebGPU device, the same group says `total runs on the CPU, there is no WebGPU device; it runs on the CPU, loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)`. A group that ran on the first tier of the owner's policy has no tier before its own, and says nothing of it.

**The report.** `fuse` resolves to the report of what the plan did:

Each group has required `dispatches` (change 0121): its direct or indirect WebGPU dispatches,
its WebGL2 draw calls, or zero on the CPU tier. Push count/scan/store stages, reduction folds
and store-only entries belong to their executing group. A group that encodes no command reports zero.
The group counts always sum to the plan total. An encoded indirect dispatch counts once even
when its device-held dimensions are zero; the host does not read them to count the command.
`workgroupShapes.length` cannot supply this count. A failed scope rejects without a partial report.
Hand-built report groups must supply their actual count; CPU groups supply zero.

```ts
interface FuseReport {
  readonly tier: 'webgpu' | 'webgl2' | 'cpu';
  readonly dispatches: number;
  readonly submissions: number;
  readonly webgpuScratch?: {
    readonly allocations: number;
    readonly allocatedBytes: number;
    readonly reuses: number;
    readonly reusedBytes: number;
  };
  readonly groups: readonly {
    readonly calls: readonly string[];
    readonly fused: boolean;
    readonly tier: 'webgpu' | 'webgl2' | 'cpu';
    readonly dispatches: number;
    readonly why?: string;
    readonly workgroupShapes?: readonly (readonly [number, number, number])[];
    readonly gpuTime?: number;
    readonly indirect?: true;
  }[];
  readonly inOrder?: true;
  readonly chunk?: { readonly key: string; readonly units: number; readonly elapsedMs: number };
}
```

`inOrder` is `true` when the plan ran in order for want of an installed planner (change 0196), and absent when the planner ran. A merged report has it when every report merged has it.

`tier` is the best tier that any call of the plan ran on, which is the best `tier` of its groups: WebGPU, then WebGL2, then the CPU tier. `dispatches` counts the dispatches the plan made on WebGPU, or the draws on WebGL2, including each reduction fold after a fused loop. `submissions` counts the `queue.submit` calls of the plan and the reads of a `Buffer` from the device that a call on the host needed. The copy of what a reduction folded to is in a submission that is counted already, and adds none. Both are counted where the calls to the device are made. `groups` lists the groups in order, each with the names of its kernel functions, whether it is `fused`, the `tier` its calls ran on (change 0118), and its `why`. Every group has `tier`: a fused group ran on WebGPU, and any other group is one call, on the tier that call ran on. `workgroupShapes` lists, in dispatch order, the triple `[x, y, z]` of each dispatch the group made on WebGPU. A compute-entry group has one triple, the resolved shape of its call (§67), which may have more than one non-unit dimension. Kernel-loop dispatches have the form `[n, 1, 1]`. The entry that stores after a function's loops (§65, change 0094) adds no triple, so a function with no loop has none. A fused group or a single-loop call has one entry: the size its calls declare (F7), 64 when none does, or 256 for a group that reduces. A lone call of a function with more than one loop has one entry for each loop, so a map loop then a reducing loop gives `[[64,1,1],[256,1,1]]`. The fold levels of a reduction are not entries; they run at the size of their reducing loop. The field is absent exactly when the group does not run on WebGPU. `indirect` is `true` for the group of an entry call with an indirect count (change 0075), and absent otherwise. On WebGPU `dispatches` counts its dispatch once, whatever the counts hold, since the plan does not read them. On the CPU tier and WebGL2 the call reads the counts from the host copy when it runs, and a read of the device that this needs is a submission. The host example reports these three scopes on WebGPU for 1,000 elements:

```json
{"tier":"webgpu","dispatches":1,"submissions":1,"groups":[{"calls":["add","mul","relu"],"fused":true,"tier":"webgpu","workgroupShapes":[[64,1,1]],"dispatches":1}],"webgpuScratch":{"allocations":0,"allocatedBytes":0,"reuses":0,"reusedBytes":0}}
{"tier":"webgpu","dispatches":2,"submissions":1,"groups":[{"calls":["add","mul"],"fused":true,"tier":"webgpu","workgroupShapes":[[64,1,1]],"dispatches":1},{"calls":["pairsum","relu"],"fused":true,"tier":"webgpu","why":"mul and pairsum run as two dispatches because pairsum reads `t[i ^ 1]` (line 38)","workgroupShapes":[[64,1,1]],"dispatches":1}],"webgpuScratch":{"allocations":1,"allocatedBytes":4000,"reuses":0,"reusedBytes":0}}
{"tier":"webgpu","dispatches":2,"submissions":1,"groups":[{"calls":["add","mul","total"],"fused":true,"tier":"webgpu","workgroupShapes":[[256,1,1]],"dispatches":2}],"webgpuScratch":{"allocations":0,"allocatedBytes":0,"reuses":0,"reusedBytes":0}}
```

**WebGPU scratch storage.** Every new runtime report includes `webgpuScratch` (change 0128).
Its four counters describe the plan's actual scratch buffer acquisitions:

| Counter          | Meaning                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| `allocations`    | New WebGPU storage buffers acquired for scratch arrays.                     |
| `allocatedBytes` | The sum of those new buffers' descriptor sizes.                             |
| `reuses`         | Existing storage buffers borrowed from the owner's pool for scratch arrays. |
| `reusedBytes`    | The sum of those borrowed buffers' descriptor sizes.                        |

A compatible ordinary `Buffer` of scalars can supply a reuse. A pooled slot with no GPU buffer
supplies none; creating its buffer counts as an allocation. Incompatible size, type or device
prevents reuse. Rebinding, clearing, uploading and returning a buffer add no acquisition.
A replacement buffer adds an allocation. Bytes include layout padding, not driver heap usage.
These counts add no GPU query, fence or readback and make no timing claim.

Empty scopes, unused scratch, fused locals and CPU-only or WebGL2-only scopes report four zeros.
Mixed-tier groups count each actual acquisition; nested scopes share their outer plan's report.
A chunk retains the same counters. Failed scopes reject without a partial report, and their
acquisitions do not enter the next successful report. The snapshot stays unchanged by later plans.
Ordinary residents, reduction partials, staging, uniforms, guards and WebGL2 or host storage
are excluded. `DeviceStatistics.allocations` and `reuses` still count `array()` calls (§69).

The optional member preserves older report literals and serialized reports. Omission means
unrecorded, not zero; a present object must supply all four counters. For example, a first plan
that acquires one 40,960,000-byte buffer reports one allocation and that many allocated bytes.
If its next plan borrows that buffer, it reports one reuse and 40,960,000 reused bytes, with zero
allocations. This is an illustrative count, not a memory-usage or performance measurement.

**Several plans as one.** The report's type, `FuseReport`, is exported from `typeshade/fuse`, from `typeshade/runtime` and from the package root (change 0071, Amendment 2), so a host that holds a report types it without importing the planner. `mergeReports(reports)`, from `typeshade/runtime` and the root, is the report of several plans as one, as a plan of several groups reports its own: `dispatches` and `submissions` summed, `groups` in the order given, each the group its report held, with its `tier`, `dispatches` and `why`, and `tier` the most capable tier any report ran on, WebGPU before WebGL2 before the CPU tier. A group keeps the `why` its own plan gave it, so a group that ran below the merged `tier`, and on the `tier` of its own plan, says nothing of it. With no report it has tier `'cpu'`, zero dispatches and submissions, no groups and four known-zero scratch counters. The four scratch counters are summed into a new object only when every input records them. Any omitted input leaves the merged `webgpuScratch` absent and unknown. A merged report has no `chunk` row (below), since it is no one chunk. It is arithmetic over the records and adds no planner dependency of its own (§69).

**The GPU time.** When the device has the `timestamp-query` feature, each group that ran on WebGPU has `gpuTime`: the GPU time of its compute passes, in nanoseconds, as the device measured it. The feature is requested when the adapter reports it, and a device without it runs the same plan with no `gpuTime` on any group, which is not 0. A group on WebGL2 or on the CPU tier has none, and neither has a group whose timestamps could not be read, or whose submission held more than 2,048 passes. The time of a group is the sum of its passes; gaps between passes are in no group's time, and the browser may round each timestamp to a coarser step. The report of a scope that runs one fused group on such a device reads:

```json
{"tier":"webgpu","dispatches":1,"submissions":1,"groups":[{"calls":["add","mul","relu"],"fused":true,"tier":"webgpu","workgroupShapes":[[64,1,1]],"gpuTime":412800,"dispatches":1}],"webgpuScratch":{"allocations":0,"allocatedBytes":0,"reuses":0,"reusedBytes":0}}
```

**Scratch arrays.** `scope.scratch(length)` makes a handle for an intermediate that you never read. A kernel call takes it where it takes an `array<f32>`. `scope.scratch(n, 'i32')` and `scope.scratch(n, 'u32')` make an `array<i32>` and an `array<u32>`. `scope.scratch(n, 'vec4f')` makes an `array<vec4f>` of `n` vectors, which is `4 × n` numbers of the `Float32Array` the handle holds. It holds zeros when the plan starts, as a new buffer does.

- A fused group holds it as a local variable of its entry, and no device buffer and no host array of `length` elements is made, when every call of the plan that names it is in that group, exactly one call of the group writes it, every access of it is at exactly `i`, and no call reads its length (`t.length`).
- Otherwise the plan makes it a zeroed array for the scope, a device buffer when a call on WebGPU binds it and a host array when a call on the host needs it, and frees it when the plan has run, whether the plan succeeded or failed. In the host example, `mul` writes `u` in the first group and `pairsum` reads it in the second, so it stays a buffer, and `t` and `v` are locals of one group each.
- A scratch array that no call writes is a buffer of zeros.
- A scratch array is a `Buffer`, a `Buffer<vec4f>` for `'vec4f'` (change 0138, Amendment A10, slice 1). `read()` rejects with a `TypeError`, and `set()`, `resize()`, `at()` and `needsUpdate` throw one. `dispose()` does nothing, since the plan frees the array. A kernel call that takes it outside the body that made it, or after the plan has run, is a `TypeError`. So is an entry call (§67) that takes it, and a draw (§67) that takes it. An entry call in the body that takes a scratch array is refused, since only a kernel call may take one: the words are those of a kernel call, `blur(): binding "t" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.`
- A `Buffer` from `array()` keeps its buffer and its write inside a fused group, so the host can read it after the scope.

| Refused                                                  | Wording                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `read()`                                                 | `read(): this is a scratch array, which the host never reads. Make it with array() to read it after the scope.`                                                                                                                                                                                                                |
| `set()`, `resize()`, `at()`, `needsUpdate`               | `set(): this is a scratch array, which the host never reads or writes. Make it with array() to use it after the scope.` The same wording names `resize()`, `at()` and `needsUpdate`.                                                                                                                                           |
| a call outside the body that made it                     | `add(): parameter "t" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.`                                                                                                                                                                                                        |
| a call after the plan has run                            | `add(): parameter "t" is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.`                                                                                                                                                                                                |
| an entry call or a draw (§67) that takes it              | `blur(): binding "t" is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.` A draw has its own name there. A draw made before the plan has run gets `fs(): binding "t" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.` |
| `scratch()` after the body returned                      | `scratch(): the body of this fuse() scope has returned. Make a scratch array while the body runs, and use it there.`                                                                                                                                                                                                              |
| a length that is not a whole number from 0 to 4294967295 | `scratch(): takes a length that is a whole number from 0 to 4294967295; got the string "8".`                                                                                                                                                                                                                                      |
| an element other than `'f32'`, `'i32'`, `'u32'` or `'vec4f'` | `scratch(): the element is 'f32', 'i32', 'u32' or 'vec4f'; got the string "f16".`                                                                                                                                                                                                                                                          |
| an empty scratch array in a call                         | `add(): parameter "t" (array<f32>): got an empty array, which WebGPU cannot bind.`                                                                                                                                                                                                                                                |
| one element type where a parameter takes another         | `add(): parameter "t" (array<f32>): got a scratch array of i32 numbers, which only an array<i32> takes.` A `'vec4f'` array gets `add(): parameter "t" (array<f32>): got a scratch array of vec4f, which only an array<vec4f> takes.`.                                                                                                                                                                                                                          |

**A reduction at the end.** `total(xs)` is the reduction of §65, `s += x` over the elements of `xs`. As the last call of a scope it takes the calls before it into its loop. `add(t, a, b); mul(u, t, c); sum = total(u)` is one loop dispatch, in which each iteration computes `t[i]` and `u[i]` and then adds `u[i]`. The folds of the partials and the result of the call are the ones the call has outside a scope (Rule 7.2), so the sum is the same bits on every tier. The loop makes one partial for each 256 iterations, and a dispatch folds 256 partials into one. The loop's dispatch and each dispatch that folds a level are in the plan's one submission. They share one device buffer of partials, each level has a uniform of its own, and the same submission copies the folded value, and the result of the call is made from that copy. With 1,000 elements that is four partials and one fold, so the report says 2 dispatches and 1 submission. With 70,000 elements it is 274 partials and two folds, so the report says 3 dispatches and 1 submission. A reduction called outside a scope is one submission in the same way.

**The tiers.** Only WebGPU fuses, and the arrays and results are the same on every tier.

- On WebGPU a group of several calls is one compute entry. The runtime builds it from the IR in the faces of the calls, emits it with the WGSL writer that `typeshade/emit` uses, and keeps it for the shape of the group: the faces, the slot each array parameter takes, and the slots that are locals, with no length and no value. A second scope of the same shape builds nothing. The entry is text that the GPU compiles, and the runtime builds no code with `new Function`.
- On WebGL2 each loop is a draw, as it is outside a scope (§65). `dispatches` counts the draws for each group and the plan, `submissions` is 0, and every group but the first says `WebGL2 runs the calls apart`. A loop that writes an `array<vec4f>` has no WebGL2 program, so that call goes to the next tier in `configure({ prefer })` that runs it, and to the CPU tier when no GPU tier does. A reduction has no WebGL2 program, so with `configure({ prefer: ['webgl2'] })` alone a call to `total` throws, and with the CPU tier after it the call runs there: its group's `tier` is `'cpu'`, and its `why` gives the reason of WebGL2, as above.
- A page that has not imported `typeshade/fuse` has no planner installed (change 0196), and a production build whose modules outside the package mention no `fuse` ships none (change 0183). `vite build` of the second leaves out the chunk of the planner and the chunks only it reached. The scope that runs there runs every call apart, as it runs outside a scope, with the same arrays and results on every tier. Each of its groups holds one call and has `fused: false`, and each group after the first says `this build carries no fuse planner, so its calls run in order` unless it has another reason. The report of such a scope has `inOrder: true`. The import of `typeshade/fuse` installs the planner for the whole page. A plugin build that mentions `fuse` keeps the planner reachable.
- The CPU tier runs the calls one after another. each group's `dispatches`, the plan's `dispatches` and `submissions` are 0, and the report says nothing of why, unless another call of the plan ran on a better tier: then a group on the CPU tier with no other reason says why it ran there, as above. It is the oracle of a fused group (Rule 11.7).
- `configure({ prefer })` orders the tiers of each call as it does outside a scope (§65).
- Each group names the tier its calls ran on (change 0118). The plan settles the tier of each call before any call runs, with the checks the call makes outside a scope, a WebGL2 program that the driver refuses among them, so the group's `tier` is the tier the call ran on.

**The example.** `loop-fuse` is a host example, `examples/hosts/loop-fuse/`. Its module has five kernel functions, `add`, `mul`, `relu`, `pairsum` and `total`, and its host has three scopes. In the first, `add`, `mul` and `relu` are one dispatch. In the second, `pairsum` sits between them and reads `t[i ^ 1]`, so there are two dispatches and a `why` that names its line. In the third, `add`, `mul` and `total` are a fused group that ends in a reduction. `bun run gate:journeys` holds the three reports above on WebGPU and each result to a reference in plain JavaScript. The unit suite holds the values on the CPU tier. The journey `journeys/loop-fuse` runs a module of the same five functions and holds each report to the dispatches and submissions that the device counts, and each group to the tier it ran on.

**A device's scope.** `dev.fuse(body)` of a device owner (§69) records the calls of `body` and runs them as one plan on that device, with everything above, and with that device's tiers. A call in the body that takes a `Buffer` of another owner, the default owner's among them, is a `TypeError` naming both owners; a `fuse` call inside the body joins the device's scope. Its recorder is built in (change 0085). The body runs once synchronously and reserves the plan's queue position before loading the executor from a fixed package-owned path. Later calls and reads wait behind it. A loading failure rejects each recorded call and each written resident's `read()`, and releases scratch arrays. Deploy the executor and shared chunks with the entry; single-file bundles may inline them.

**A chunk of a long kernel.** `dev.fuse(body, { chunk: { key, units } })` runs one chunk of a
kernel loop that you cut (§65, change 0074). `key` names the loop, and `units` is the work the
chunk holds: sweeps, trials, iterations. The plan runs alone, at the place `fuse` was called:

1. The device waits for the work it submitted before, as `dev.wait()` does, so the time is the
   chunk's alone.
2. It starts a wall clock (`performance.now()`) and runs the plan.
3. It fences the plan as `dev.wait()` does and stops the clock.
4. It learns the rate of `key`, which `dev.chunkSize()` and `dev.chunkRates` read.

The report gains `chunk: { key, units, elapsedMs }`, and the promise resolves after the fence. A
call you queue after the chunk is in neither its plan nor its time. A plan with no `chunk` runs as
above and does not wait for the fence. `fuse(body)` of `typeshade/fuse` takes no
chunk. These are the refusals, each a `TypeError` that rejects the promise:

| Refused                                         | Wording                                                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| a key that the second argument does not take   | `Device #1.fuse() sets chunck, which the options object does not take; the options object takes the key chunk.`               |
| a key that `chunk` does not take                | `Device #1.fuse() sets chunk.unit, which chunk does not take; chunk takes the keys key and units.`                            |
| a `key` that is not a non-empty string          | `Device #1.fuse(): chunk.key takes a non-empty string that names the kernel loop.`                                             |
| `units` that is not a whole number of 1 or more | `Device #1.fuse(): chunk.units takes a whole number of 1 or more.`                                                             |
| a chunked plan inside another `fuse()` body     | `the kernel queue: a call that joins it cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`    |

**Not yet.** A group fuses calls at the same index, one loop each. A stencil, a gather, a strided write and a function with two loops stay apart. WebGL2 does not fuse: change 0058 planned a fused group that writes one array there, and it is not built. A scratch array holds a number or a `vec4f`; a `vec2f`, a `vec3f`, an integer vector or a struct element is a later change, and so is a view over part of an array.

## 72. The common algorithms: `typeshade/algorithms`

TypeShade has a language, a compiler, an oracle and a runtime, and since change 0072 a library:
two **common modules**, written in `"use typeshade"` and published under subpaths of the package
(Rule 11.20). `typeshade/algorithms` is the copy, the fill, the maps, the reductions, the scan, the
compaction and the histogram over arrays. Every function of it is a kernel function (§65), so it
runs on WebGPU, on WebGL2 and on the CPU tier, gives on each the bits the CPU oracle gives, and
fuses with its neighbours in a `fuse` scope (§71) as far as the facts allow. A host that uses it
inherits the gates that hold that, instead of writing them.

**The host face.** Host code imports the subpath as it imports any package and calls each function
over `Buffer`s (§65), alone or inside a `fuse` body:

```ts
import { fuse } from "typeshade/fuse";
import { fill, add, relu, sumAxis, exclusiveScan, compact } from "typeshade/algorithms";
import { fillUniform } from "typeshade/random";

await fuse(() => {
  fill(t, 1); // t[i] = 1
  add(u, t, b); // u[i] = t[i] + b[i]
  relu(v, u); // v[i] = max(u[i], 0): one dispatch with the two before it
  sumAxis(rows, v, columns, 1); // a group of its own: it reads v at another index than i (F3)
});

await fuse(() => {
  fillUniform(noise, 12345);
  exclusiveScan(offsets, flags, sums); // sums: the caller's scratch, about sqrt(n) elements
  compact(kept, rows, flags, offsets);
});
```

Each function writes every element of its output (Rule 8.23), so a pooled array needs no zeroing;
`histogram` is the one exception, which adds into the bins it is given. An array parameter is an
`array<f32>` unless the row says otherwise.

| Group            | Functions                                                                                                                                                           | Contract                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Copy and fill    | `copy(out, x)`, `fill(out, value)`, `sequence(out, start, step)`                                                                                                    | One loop at `i`. `sequence` writes `start + f32(i) * step`.                                                                                                                                                                                                                                                                              |
| Binary maps      | `add`, `sub`, `mul`, `div` as `(out, a, b)`; `scale(out, x, k)`                                                                                                     | One loop at `i`.                                                                                                                                                                                                                                                                                                                         |
| Unary maps       | `abs`, `neg`, `sqrt`, `rsqrt`, `exp`, `log`, `expm1`, `log1p`, `floor`, `ceil`, `round`, `sign`, `sin`, `cos`, `tan`, `tanh`, `sigmoid`, `relu` as `(out, x)`; `clip(out, x, lo, hi)` | One loop at `i`. `expm1` and `log1p` keep a series where `\|x\| < 0.01`; `sigmoid` reaches `exp` through the non-positive side. In the shader module each is `<op>Map` (`absMap`), since a kernel function cannot carry a builtin's name; the host face exports it under the builtin's name (change 0072, Amendment 1). |
| Whole reductions | `sum(x): f32`, `max(x): f32`, `min(x): f32`                                                                                                                         | A kernel function with a result, folded in Rule 7.2's one tree order on every tier. `max` and `min` start from the lowest and the highest finite `f32`. In the shader module they are `sum`, `maxAll` and `minAll`.                                                                                                                      |
| Axis reductions  | `sumAxis`, `meanAxis`, `prodAxis`, `maxAxis`, `minAxis`, `argMaxAxis`, `argMinAxis` as `(out, x, axis: u32, inner: u32)`                                            | `x` is read as `[outer, axis, inner]`. One loop at `i` over `out`, each element a serial fold in ascending `k`. `argMaxAxis` and `argMinAxis` write the index as `f32`, the first maximum or minimum winning a tie.                                                                                                                         |
| Scan             | `inclusiveScan(out, x, sums)`, `exclusiveScan(out, x, sums)` over `array<u32>`                                                                                       | Two loops of one kernel function, with no barrier (change 0072, Amendment 1): the first writes the sum of each block of `x` into `sums`, the caller's scratch of at least one element; the second writes each element's prefix within its block plus the sums of the blocks before it. The block is `ceil(x.length / sums.length)`, so a `sums` of about `sqrt(n)` elements costs about `2 n sqrt(n)` reads. Both loops run on WebGL2; their `x.length` and `sums.length` reads use element counts supplied by the call. |
| Compaction       | `compact(out, x, flags: array<u32>, offsets: array<u32>)`                                                                                                           | The elements whose flag is 1, in their order, where `offsets` is the exclusive scan of `flags`; 0 past the count of kept elements. Written as a gather at `i`, the source found by a binary search over `offsets[k] + flags[k]`, since a scatter to `offsets[i]` runs on the CPU only (Rule 8.22, R3). It also runs on WebGL2, using the supplied element count for `x.length`. |
| Histogram        | `histogram(bins: array<u32>, x, lo, hi)`                                                                                                                            | Adds the count of `x` in each of `bins.length` equal bins over `[lo, hi)` into `bins`, a value outside clamped to the edge bins. Each add is an atomic on WebGPU and a plain add in iteration order on the CPU tier; the WebGL2 tier does not support a kernel function's atomic add yet, so the call falls to the next tier (Rule 11.8). The caller zeroes `bins`.                         |

**The planner's facts.** Every map writes `out` at `i` and reads its inputs at `i`, so a chain of
maps is one dispatch (F3), and a whole reduction joins a chain as its last call (F6). An axis
reduction, a scan and a compaction read their input at another index than `i`, so each starts a
group of its own after a call that wrote that input; `fill → add → relu → sumAxis` is two dispatches
in one submission, the first three calls and then the axis reduction. `src/common-modules.test.ts`
holds the grouping of each function after a `copy` that wrote its input.

**The device face.** The subpath's `typeshade` condition names the shader module
`src/algorithms/index.shade.ts`, so a `"use typeshade"` file may import from it (§68); its exports
are the kernel functions, which no function calls (Rule 8.6), so the device face of this module is
empty in the first delivery. The helpers a kernel composes over its own workgroup memory are a
later delivery (change 0072, decision D4).

**What it is held to.** `src/common-modules.test.ts` holds the baked host face (`src/algorithms/
index.ts`, `face.ts` and `view.ts`, baked by `scripts/bake-common-modules.ts` from the shader
module) to the sources, each function to its contract on the CPU tier, and each face's facts to the
grouping above. The common-module arm of `scripts/gpu-differential.ts` calls every function through
the host face on WebGPU and on WebGL2, each tier required alone, against the f32 oracle: bit for
bit where the determinism report lists no row for the function, and within 32 ULP or 2^-11 where
it lists one (`exp`, `log`, `sin`, `cos`, `tan`, `tanh`, `inverseSqrt`, `/`), printing the largest
distance it saw. The two scans and `compact` are required on WebGL2. A function a tier refuses
(the three whole reductions and `histogram` on WebGL2) falls to the next tier of a host's
`prefer` (Rule 11.8); the arm names each refusal and holds the function on the tiers that run it.
`scripts/bundle-boundary.ts` holds the host face to `typeshade/runtime` and `src/core/` and to its
budget.

**Not yet.** Sort, partition, a segmented reduction, `reduceByKey`, a nearest-neighbour search,
matrix products and `f64` linear algebra, a workgroup-memory scan, and the workgroup-level helpers
a kernel composes: each a later delivery under change 0072's decision D6.

## 73. The common generators: `typeshade/random`

`typeshade/random` is the second common module (Rule 11.20, change 0072): the generators and
hashes a kernel draws from, and the fills a host calls, each giving the same bits on every tier.

**The device face.** A `"use typeshade"` file imports the three scalar helpers and calls them in
its own kernel or entry:

```ts
"use typeshade";
import { xorshift32, hash32, uniform } from "typeshade/random";

export function jitter(out: array<f32>, seed: u32): void {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = uniform(hash32(seed ^ i));
  }
}
```

| Face   | Functions                                                              | Contract                                                                                                                                                                                                        |
| ------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device | `xorshift32(state: u32): u32`                                          | One step of xorshift32 (shifts 13, 17, 5). A zero state stays zero, and the caller seeds with a non-zero word.                                                                                                  |
| Device | `hash32(x: u32): u32`                                                  | A 32-bit integer finaliser, the `lowbias32` constants (`x ^= x >> 16; x *= 0x7feb352d; x ^= x >> 15; x *= 0x846ca68b; x ^= x >> 16`), for a stateless draw from an index. `hash32(0)` is 0.                     |
| Device | `uniform(word: u32): f32`                                              | The 24 high bits of `word` as an `f32` in `[0, 1)`: `f32(word >> 8) / 2^24`, exact in f32, so the same word is the same number on every tier.                                                                   |
| Host   | `fillUniform(out, seed: u32)`, `fillWords(out: array<u32>, seed: u32)` | Kernel functions. Element `i` is `uniform(hash32(seed ^ i))` and `hash32(seed ^ i)`, so the result depends on the seed and the index only, not on the tier or the dispatch shape. Element `i = seed` draws the word 0. |
| Host   | `generator(seed: u32): () => number`                                   | Plain JavaScript, the same `hash32` and `uniform` of the baked face over a counter from 0, so a host-side shuffle and a device-side draw from one seed agree bit for bit (decision D5). The seed is a 32-bit word. |

**The host face.** Host code imports the same subpath; the three helpers are there too, as
functions that run on the CPU (§64), and `fillUniform`, `fillWords` and `generator` beside them.
`src/common-modules.test.ts` holds `fillUniform(out, seed)` on the CPU tier to `generator(seed)`
element for element, and `scripts/gpu-differential.ts` holds the two fills on WebGPU and WebGL2 to
the f32 oracle.

**Not yet.** A normal distribution, a counter-based generator with a larger state (Philox, PCG)
and a permutation: each a later delivery under change 0072's decision D6.

## 74. A Map and a Set in a kernel function

A kernel function (§65) may take ECMAScript's `Set<K>` or `Map<K, V>` as a parameter (change
0080). Its loops add to it, and the host reads back JavaScript's own `Map` or `Set`. The concept
is ECMAScript's. How a tier computes it is the tier's.

```ts
"use typeshade";

export function labels(pixels: array<u32>, seen: Set<u32>): u32 {
  for (let i: u32 = 0; i < pixels.length; i++) {
    if (pixels[i] !== 0) {
      seen.add(pixels[i]);
    }
  }
  return seen.size;
}

export function lookup(keys: array<u32>, last: Map<u32, f32>, out: array<f32>) {
  for (let i: u32 = 0; i < keys.length; i++) {
    out[i] = last.has(keys[i]) ? last.get(keys[i])! : -1.;
  }
}
```

```ts
const seen = new Set<number>();
const n = await labels(pixels, seen); // seen holds each label once, in the order first seen
```

**The spelling.**

- `K` is `u32`, `i32`, `f32` or a key type (§75, change 0081). `V` is a type an array may hold: a scalar, a vector, a matrix, a
  struct or an array with a size.
- `s.add(k)` and `m.set(k, v)` are statements inside a loop of the function, any number of
  times in an iteration and in any branch.
- `c.has(k)` is a `bool`, `c.size` a `u32`, and `m.get(k)` a `V`.
- `m.get(k)` is read only where `m.has(k)` guards it, for the same `m` and the same `k`: in the
  `then` of an `if`, after the `?` of a conditional, or right of an `&&`. A shader value has no
  `undefined`. The editor types `get` as ECMAScript does, `V | undefined`, so write
  `m.get(k)!`.
- A `Map` or a `Set` anywhere but a kernel function's parameter is refused (`TS8002`), and so is
  a key that is not a `u32`, an `i32`, an `f32` or a key type. `Map<string, V>` and
  `Set<string>` stay refused because their key set is open. `delete`, `clear`, every other member, a
  local that holds one, iteration over one, and an `add` or a `set` outside a loop are refused
  (`TS8099` and `TS8003`).

**The meaning.** The entries are those a sequential run of the function leaves, on every tier:

- A key is added once. Its place in the order is the first `add` or `set` of it, iteration by
  iteration and statement by statement.
- A `Map` keeps the value of the last `set` of each key.
- Keys compare by SameValueZero, ECMAScript's rule: one `NaN` key holds every `NaN`, and `-0` is
  `0`.
- A loop that adds to a `Map` or a `Set` does not read it (Rule 8.22, R4), since each answer
  depends on the iterations before. Read it after the loop, or in a later loop that does not add
  to it. A loop that reads one it adds to runs on the CPU, with `TS8070`.

**The host.** The caller passes a JavaScript `Map` or `Set`, by reference, as it passes an array.
Its entries are there before the loop, and when the call resolves the new entries are in it, in
insertion order. A key it held keeps its place and takes the value set last. The call refuses,
with a `TypeError` that names the parameter, a value that is not the `Map` or the `Set` the
parameter says, and the first key or value that does not fit its type. The host view types the
parameter as `Set<u32>` or `Map<u32, V>` for numeric keys, with the name of the key's type from
the host type family (§64), and as `Set<K>` or `Map<K, V>` with the string literal union for a
key type.

**The tiers.** The CPU tier runs the function with JavaScript's own `Map` and `Set`, and it is the
oracle. On WebGPU a loop that adds runs as a loop that pushes (§65): each `add` or `set` pushes a
record, its key and a `Map`'s value, in the order of a sequential run, and the call applies the
records to your `Map` or `Set` in that order. A loop that reads a `Map` or a `Set` (`has`, `get`,
`size`) that no loop of the function adds to finds each key by a binary search over the keys the
call uploads. A loop may read what an earlier loop of the same function added: the call applies
that loop's records first, then uploads the collection. A loop that adds after one that reads, two
loops that add to one, and an `add` inside a nested loop run the function on the CPU tier in this
version, and the call says why. The WebGL2 tier does not support such a function yet (change
0080, Rule 11.8). A `fuse` plan runs the call in a group of its own (§71).

Last updated: 2026-10-22

For a key-type `K` (§75), each host key is a string from the union. The call converts strings
to ids before the loops and ids back to strings after them. An existing key keeps its place;
new keys follow in first-insertion order. A host key outside the union is a `TypeError` naming
the parameter. Open `string` keys stay refused (change 0081, decision 3).

## 75. String keys and Record

A union of string literal types is a _key type_ (change 0081, Rule 4.1): a closed set of names,
such as a channel, a material or a mode. No string reaches the GPU. The compiler gives each
member an id, a `u32` from 0, and a value of the key type is that id on every target.

```ts
"use typeshade";

type Channel = "r" | "g" | "b";

export function gain(c: Channel, x: f32): f32 {
  switch (c) {
    case "r":
      return x * 1.2;
    case "g":
      return x;
    default:
      return x * 0.8;
  }
}

export function brightest(r: f32, g: f32, b: f32): Channel {
  if (r >= g && r >= b) {
    return "r";
  }
  return g >= b ? "g" : "b";
}
```

```ts
gain("g", 0.5); // 0.5
brightest(0.1, 0.9, 0.2); // "g"
```

**The ids.** The ids follow the members sorted by their UTF-16 code units, so `"b"` is 0, `"g"`
is 1 and `"r"` is 2 above. Two spellings of one union, `"r" | "g" | "b"` and `"b" | "r" | "g"`,
are one type and give the same ids. One string literal type, `"r"`, is a key type of one member.

**The operators.** A key type takes `===` and `!==` (and `==`, `!=`) against a value of the same
key type, and `switch` over its members. Every other operator is refused, since an id is no
number an author computes with. A value of another key type, and a number, are no values of it,
in either direction: `const c: Channel = x` with `x: u32` is refused, and so is
`const n: u32 = c`.

**A string literal where a key type is expected.** It is a member of the key type, and the
compiler writes its id: an initializer, an assignment, an argument, a `return`, an operand of
`===` or `!==` beside a value of the key type, and a `case`. A string that is none of the
members is refused there. Everywhere else a string stays refused (§28), and `string` itself
too: its set of values is open.

**The host** (§64, Rule 8.21). A key-type parameter or result is the string itself. The host
view types it as the union, `"b" | "g" | "r"`, and the call refuses a string outside it with a
`TypeError` naming the function and the parameter:
`gain(): parameter "c" ("b" | "g" | "r"): got the string "q", which is not one of "b" | "g" | "r".`

**`Record` over a key type.** `Record<K, V>` with `K` a key type is a table with one value of
`V` for each member. It is an `array<V, N>`, `N` the number of members, indexed by the
member's id. It is no struct: WGSL cannot pick a field by a value, and every field of a
`Record` has the one type `V`.

```ts
"use typeshade";

type Channel = "r" | "g" | "b";

const GAIN: Record<Channel, f32> = { r: 1.2, g: 1.0, b: 0.8 };

export function boost(c: Channel, x: f32, by: Record<Channel, f32>): f32 {
  return x * GAIN[c] * by[c] * by.r;
}
```

```ts
boost("g", 0.5, { r: 1, g: 2, b: 1 }); // 0.5 * 1.0 * 2 * 1
```

- `r[k]` with `k` of the key type is an index. `r.g` and `r["g"]` are the constant index of
  `"g"`. A number, a value of another key type and a name that is no member are refused, and so
  is `r.length`: a `Record` has its keys and nothing else.
- An object literal where a `Record` is expected has one value for each member, in any order. A
  missing member and an extra one are refused.
- A `Record` is a local, a parameter, a result, a field, a module constant and a value in a
  binding, as an array of its size is.
- `K` may also be an enum or a union of integer literals whose distinct values are exactly
  0 through N-1. Each member indexes by its value, even when declared in another order.
  A numeric domain with gaps, a negative value or a noninteger is refused with its values.
  `Record<u32, V>` is refused: its set of keys is open, and
  an array or a `Map` (§74) is the type for it.

On the host a `Record` parameter or result is an object with one property for each member. The
call refuses an object with a member missing or with another property:
`boost(): parameter "by" (Record<"b" | "g" | "r", f32>): at .b, the key is missing.`

In a binding of an entry (§67) and in a kernel function's array with no size (§65), a key is
its id, a number, and a `Record` the array of its values in id order. This is the open
deviation D1 of change 0081. The call converts parameters, results and collection keys.


**Numeric keys.** A numeric `Record` is also an array on every target. Its host value has
numeric object properties. Computed enum member names are accepted in its object literal:

```ts
"use typeshade";

enum Lane { Blue = 2, Red = 0, Green = 1 }
export function weight(k: Lane, by: Record<Lane, f32>): f32 {
  const gain: Record<0 | 1 | 2, f32> = { 2: 0.5, 0: 1.5, 1: 1.0 };
  return by[k] * gain[k];
}
```

The keys of `Record<0 | 2, f32>` are refused:
`A numeric Record<K, V> needs the values 0 through N-1; "0 | 2" has 0, 2. Use consecutive values starting at 0.`

**Collections.** A kernel function's `Map<Channel, V>` and `Set<Channel>` (§74) use the same
ids. The host passes string keys. The call converts them before the loops, converts ids back
after the loops, and keeps insertion order. A string outside the union is a `TypeError` that
names the parameter. `Map<string, V>` and `Set<string>` remain refused.

The complete example is `examples/hosts/string-keys-record/string-keys-record.shade.ts`, with
its caller in `examples/hosts/string-keys-record/host.ts`. It runs on WebGPU, WebGL2 and the CPU
tier. `examples/hosts/host-set-unique/host.ts` also calls a kernel with string-keyed collections.
## 76. Optional values: `T | undefined`, `T | null` and three states

A union of two or more GPU types, `f32 | vec3`, is held as `{ tag: u32, m0, m1, … }` in the
positions an optional has (change 0160, Rule 7.10). The tag is set from the member written and
read by a narrowing test. A union of an optional member takes one more tag value for the absent
state. A union in a binding, a module variable, an override or an entry's or a kernel function's
parameter or result is refused as not supported yet. A function whose result type does not
include `undefined` and that has a path to the end of its body without a `return` is refused with
`TS8021` in the compiler and in the editor. A statement after a statement that returns on every
path is unreachable, so it does not make such a path. A body that holds a loop that never exits
(`for (;;)` or `while (true)` with no `break` that leaves it) ends every path, so `while (true) { return x; }` needs
no `return` after it. The lowering ends such a function with a `return` of the zero value of the result, because Tint
reads `for (…; true; …)` at the end of a function as a loop that can fall through. A loop that a constant leaves with
no exit (`while (true) { if (false) { return x; } }`) is taken in the same way, and WebGL2 refuses its GLSL with
"Infinite loop detected", as it did before for such a loop with a `return` after it.

Change 0098 adds `T | null` and `T | null | undefined` throughout function-scope declarations:
classes and their fields, constructors, instance/static methods, getters/setters, callable
fields, free/namespace/local functions, callbacks, generic functions/classes and fixed arrays.
The two-state types share `{ value, present }` storage but keep distinct logical identities.
Three-state storage adds `isNull`, false for undefined and true for null when absent. A `?`
adds undefined even when the declared payload already includes null. Uninitialized class
fields use null for null-only types and undefined otherwise; nullable locals remain unassigned.

Strict tests distinguish null and undefined, including partial narrowing after excluding one.
A strict test against an impossible absent literal is constant but evaluates its operand once.
Two-state values widen to three states; they cannot silently become each other. Reference
arguments require exact logical storage. `?:` joins the arms' states, while `??` retains only
the fallback's absence. An optional chain gives undefined for an absent receiver and preserves
the member for a present receiver. All conversion temporaries obey branch short circuit.
`examples/gallery/null-values/null-values.shade.ts` demonstrates nullable class values and members on both targets.
The examples below also document the original undefined-only subset.

An optional value is a value that may be absent, written the way TypeScript writes it (change
0088, Rule 7.10): a type `T | undefined`, a `return undefined;`, a test `v === undefined` and a
fallback `v ?? d`. The compiler carries whether the value is there. Before this change `TS8002`
refused `f32 | undefined` and asked the author to carry a `bool` by hand, so libraries carried
a sentinel value such as `1e20` instead, which no checker tests.

```ts
"use typeshade";

type Curve = (x: f32) => f32 | undefined;

function root(x: f32): f32 | undefined {
  if (x < 0.) {
    return undefined;
  }
  return sqrt(x);
}

function sampleOr(f: Curve, x: f32, fallback: f32): f32 {
  const v = f(x);
  if (v === undefined) {
    return fallback;
  }
  return v;
}

export function probe(x: f32): f32 {
  return sampleOr(root, x, 0.) + (root(x) ?? 1.);
}
```

**The lowering.** Each `T | undefined` is one internal struct of two fields, the value and a
`bool`, the same on WGSL, on GLSL ES 3.00 and on the CPU oracle. The struct is named `__opt_`
and the type's key (`__opt_f32`, `__opt_vec2_f32`, `__opt_Hit` for a struct `Hit`), which no
author may write (Rule 2.2); each writer spells it afresh under §62, since a name that begins
with `__` is reserved on both targets:

```wgsl
struct _opt_f32_ {
  value: f32,
  present: bool,
}

fn root(x: f32) -> _opt_f32_ {
  if ((x < 0.0)) {
    return _opt_f32_(0.0, false);
  }
  return _opt_f32_(sqrt(x), true);
}
```

GLSL ES 3.00 emits the same struct and the same constructors, `_opt_f32_ root(float x)`, and
the CPU oracle holds `{ value, present }`. The absent value is the zero of `T` and `false`; a
present value is the value and `true`. A `let v: T | undefined;` with no initializer starts
absent, with an explicit initializer on every target (`var shade: _opt_f32_ = _opt_f32_(0.0,
false);`), which is the zero Rule 7.6 starts every local at. Nothing in the flag depends on
NaN: an `f32` that holds a NaN is a present value. The struct is in no `reflect()` output,
since no binding may hold one.

Each internal struct is declared before the first struct of the module that holds it, and
after the struct its `T` names; one no declared struct holds comes after every declared struct
(change 0093, decision D11), on every target, since GLSL ES 3.00 needs a struct declared before
its use and a reader of the WGSL and the IR needs one order. `class Hit { t: f32; n: vec2 |
undefined }` emits:

```wgsl
struct _opt_vec2_f32_ {
  value: vec2<f32>,
  present: bool,
}

struct Hit {
  t: f32,
  n: _opt_vec2_f32_,
}
```

**`T`.** What a function-scope struct field may hold: a scalar, a vector, a matrix, an
emulated `f64` or `vecNf64`, an array with a size, a struct, or a key type (§75).
`f32 | undefined | undefined` is the same type, as TypeScript flattens it. A texture, a
sampler, an atomic, an array with no size, a `Map`, a `Set`, `void` and an optional are
refused: `TS8002 "texture_2d<f32> | undefined" would hold a texture_2d<f32> and a flag saying
whether it is there, and an optional holds what a function-scope struct field may: a scalar, a
vector, a matrix, an array with a size or a struct.`

**Where an optional value may stand.**

| Position | |
| --- | --- |
| a `let` or `const` in a function body, with or without a type annotation | allowed |
| a parameter of a function that is not an entry and not a kernel function, of a method, of a local function | allowed |
| the result of such a function, written or inferred (§14, Rule 8.19) | allowed |
| the parameters and the result of a function-typed parameter (§14, Rule 8.18) | allowed |
| a field of a class, an interface or a type literal, a parameter property included, `f: T \| undefined` or `f?: T`, the struct in function scope | allowed (change 0093) |
| an array element, `array<f32 \| undefined, 4>`, the array in function scope | allowed (change 0093); `(f32 \| undefined)[]` is the array with no size `array<f32 \| undefined>` (§20, change 0114), refused for its element as that array is |
| an optional parameter `x?: T` on a helper, a method, a static function, a constructor, a local function, a function-typed parameter's type and an arrow function written as an argument | allowed (change 0093): `x` is `T \| undefined`, and a call may omit it |
| `x?: T` on an entry point or on a kernel function, `x?: T = d`, a required parameter after an optional one | refused (`TS8020`) |
| a struct with an optional field, or an array of optionals, as a uniform or storage binding, a workgroup or private module variable, a module constant or an override | refused (`TS8002`) at the declaration, naming the field (change 0093) |
| the same as an entry point's parameter or result, a vertex or fragment IO struct, or as a kernel function's parameter, a storage array's element, a `Map` or `Set` value | refused (`TS8002`) at the parameter or the result, naming the field (change 0093) |
| a kernel function's result, directly or through a struct's field | refused (`TS8002`) at the result type, naming the field; the remedy names a `u32` flag in an array the function writes, or a struct with a `found: u32` field (#792) |
| an enum member, a `Map` value, a `Record` value | refused (`TS8002`) |
| an exported helper's parameter or result, on the host (§64), a struct with an optional field, an array of optionals and an optional parameter included | no host value |

Function scope is the type of a local, a parameter, a function's result or a function-typed
parameter's parameter or result, or a field or an element of one of these. One struct
declaration may serve a binding and a local; a struct that holds an optional serves function
scope only, and a binding that names it is refused at the binding (change 0093, decision D1).

A refused position is one sentence that names it: `TS8002 "f32 | undefined" holds a value and
a flag saying whether it is there, which a local, a parameter, a function's result, a struct
field or an array element may hold; a binding may not. Carry a u32 flag beside the value,
"f32".` Through a struct or an array the sentence names the field or the element that holds
it (change 0093): `TS8002 "U" holds "w: f32 | undefined", a value and a flag saying whether it
is there, which a local, a parameter, a function's result, a struct field or an array element
may hold; a binding may not. Carry a u32 flag beside the value, "f32".`; a nested field reads
`"V" holds "u.w: f32 | undefined", …`, an array `"array<f32 | undefined, 4>" holds "[i]: f32 |
undefined", …`, and a struct with an array field `"xs[i]: f32 | undefined"`. The position is
one of `a binding`, `a module variable`, `a module constant`, `an override`, `an entry point's
parameter`, `an entry point's result`, `a kernel function's parameter`, `a kernel function's
result`, `a Map value` and `a Record value`. The remedy names a `u32`, since WGSL forbids a
`bool` in host-shareable memory. A kernel function's result crosses to the host, which has no
value for an optional (§64), so its remedy names two forms: `Carry a u32 flag beside the value,
"f32", in an array the function writes, or return a struct with a "found: u32" field beside
it.` (#792).
The reasons: WGSL forbids a `bool` in host-shareable memory, so a binding cannot hold the flag;
a struct field or an array element in a binding would change a layout `reflect()` reports
(§51); an entry's IO has no `bool` interstage form. `null` and `undefined` alone as types are refused because they supply no payload type.
Write `T | null` or `T | undefined` as appropriate. Their literals are accepted in a matching
optional context, and both are accepted as presence-test operands.

**A struct field** (change 0093, decisions D3 and D4). A field `f: T | undefined` of a class,
an interface or a type literal, a parameter property included, has the internal struct as its
type, in the field's place among the members. `T` is what an optional may hold, so a field may
hold an optional of a struct, and that struct may hold an optional field of its own. `f?: T` is
the same type, and an object literal may omit it: the omitted field is absent.

```ts
class Hit {
  t: f32;
  n: vec2 | undefined;
  r?: f32; // the same type as `r: f32 | undefined`
}

function make(x: f32): Hit {
  const h = new Hit(); // h.n and h.r start absent
  h.t = x;
  if (x > 0.) {
    h.n = vec2(x, 1.); // present
  }
  return h;
}

function flat(t: f32): Hit {
  return { t, n: undefined }; // `r` omitted: absent
}
```

`undefined` written for the field, in an object literal (`{ t: 1., n: undefined }`), in a
constructor argument or in an assignment (`h.n = undefined`), is the absent value; a `T`
written there is present. A class field with no initializer starts absent in `new C()`, since
the absent value is the zero of the internal struct and `new C()` starts each field at its zero
(§26); a field with an initializer, `n: vec2 | undefined = vec2(0., 1.)`, starts present. A
field read `h.n` is an optional value and takes every form of this section: `h.n ?? d`,
`h.n === undefined`, `h?.n`, and a narrowed read, which lowers to `h.n.value`. `f?: T` whose
`T` an optional may not hold is refused as `T | undefined` is: `TS8002 "t?" on "Q" would hold a
texture_2d<f32> and a flag saying whether it is there, and an optional holds what a
function-scope struct field may: a scalar, a vector, a matrix, an array with a size or a
struct.` The `TS8010` sentence `Optional field "y?" on "Q" is not supported: a struct field is
always present in the buffer the host fills.` is retired.

**An array element** (change 0093). `array<T | undefined, N>`, and `[a, undefined, c]` against
that type, hold the internal struct as the element. `xs[i]` is an optional value, a `for…of`
loop's variable is one, and the array methods of §63 that take a callback hand it an optional
element, as they hand any element type. `array<T | undefined>` with no size is a storage array,
which no binding and no kernel function's parameter may hold. An element read is not narrowed
(below): take it in a `const` first, or read it through `??`.

**Narrowing.** The compiler follows TypeScript's control-flow narrowing of a local or a
parameter read by its name, and of a member path rooted at one, `h.n` or `h.a.n` (change 0093,
decision D2; `src/compiler/ts/narrowing.ts`), so a program the editor accepts compiles (§49):

- `v === undefined`, `v !== undefined`, `v == undefined` and `v != undefined`, in either
  operand order, and `!` of each; loose `v == null` and `v != null` have the same meaning,
  including reversed operands and parenthesized literals (change 0098, D4);
- the conditions of `if`, `?:`, `&&`, `||`, `while` and `for`, and an early `return`, `break`
  or `continue`; a bare `discard` (§10) does not end a path for the walk, since TypeScript's
  flow does not know it, so a read after `if (v === undefined) { discard; }` is refused in both
  halves, and the read goes in an `else`;
- an assignment or an initializer: after `v = 1.` the name is present, after `v = undefined`
  absent; `const w = v` after a test is an `f32`, and before one an `f32 | undefined`; the same
  for a path, `h.n = 1.` and `h.n = undefined`;
- `v ??= d` and `h.n ??= d`, after which the name or the path is present;
- inside a local function or an arrow function, TypeScript's rule for a closure: a `const`
  keeps its narrowing, and a `let` or a parameter keeps it only when nothing assigns it after
  the closure; a member path keeps no narrowing there, since TypeScript keeps one only for a
  `readonly` field, which the walk does not read (a recorded divergence, Rule 7.2);
- a member path is cleared by an assignment to a prefix of the path or to the root (`h = …`,
  `h.a = …`), by a compound assignment, `++` or `--` on the path, a prefix or the root, and by
  a call that takes the root by reference: `f(h)` where `f` is a function of the file that
  writes its parameter at that index (§70, change 0142), and `h.m()` where `m` is a method of a
  class of the file that writes through `this` (§26) or a setter; after one the path reads
  un-narrowed.

A loose `v == null` is `!v.present`, and `v != null` is `v.present`. The tested expression
runs once, including a function call or getter with effects.

A narrowed read of `v` lowers to `v.value`, of a path to `h.n.value`, and `v === undefined` to `!v.present`
(`(v.present == false)` in the emit). Two paths that disagree, and a loop that may change `v`,
leave it un-narrowed.

Four forms TypeScript narrows are not followed, each a recorded divergence (Rule 7.2). After a
user type guard (`x is f32`) or an aliased condition (`const ok = v !== undefined; if (ok) …`)
the read of `v` is refused as un-narrowed, with the test to write in the condition.
`switch (true)` is refused as a `switch` over a `bool` (`TS8003 switch scrutinee must be i32 or
u32, got bool.`, §14). `typeof v === "undefined"` is its own refusal: `TS8099 "typeof v" has no
shader form: a value's type is fixed where it is declared. Test an optional value with "v ===
undefined" or "v !== undefined".`

An element access `xs[i]` is not narrowed, with a literal index either (change 0093, decision
D2, a recorded divergence, Rule 7.2); its sentence names the copy to test: `TS8003 "xs[0]" is
"f32 | undefined" here, and "*" takes an f32. Take it in a const first, "const x = xs[0]; if (x
!== undefined)", or give the absent case a value, "xs[0] ?? 0.".`

**The operators.**

| Written | Lowered |
| --- | --- |
| `v ?? d` | `select(d, v.value, v.present)`; an `if` when `d` writes, so `d` runs only when `v` is absent (Rule 7.9), and when `d` is costly (change 0097, §31); `d` optional makes the result optional (`a ?? b ?? 1e3`) |
| `o?.f`, `o?.xy`, `o?.[i]` | an optional of the member, `{ value: o.value.f, present: o.present }`; the member of an absent `o` is its zero, and the flag alone says what the result is |
| `v === undefined`, `v !== undefined` | `!v.present`, `v.present` |
| `v === x`, `x` a `T` | `v.present && v.value == x`; `!==` is its negation |
| `v === w`, both optional | equal flags and, when both are present, equal values: two absent values are equal |
| `v ??= d` | `if (!v.present) { v = d; }` |

Both comparisons apply where `===` applies to `T` (§27, §52): on a vector the result is a
vector of bools picked by the flag through `select`, and on a struct, an array or a matrix the
comparison is refused with `Compare the fields, or test the flag alone, "v !== undefined".` A
value a lowering reads twice, a call (`f(x) ?? d` reads its flag and its value), is bound once
to a temporary ahead of its statement and after what stands on its left (`let _opt = root(x);`,
Rule 7.9), since a call runs once; a name
or a member of one needs none. Where no statement can take the temporary, a loop's condition,
it is refused: `TS8099 "f(x)" is read twice here, for its flag and its value, and runs once:
take it in a const on a line of its own first, or, in a loop's condition, in a local the body
assigns.` `v ?? d` on a `v` that is never absent is `v`, as TypeScript reads it, and `?.` on
such an `o` reads as `.`.

**A function result** (§14). `return undefined;` is the absent value where the result type is
`T | undefined`. A function that writes no result type and has `return undefined;` beside
`return x * 0.5;` returns `f32 | undefined`, as TypeScript infers it (Rule 8.19), and the editor
hovers it so. A bare `return;` and a path that ends the body without a `return` are the absent
value too, as TypeScript reads them (change 0099): `if (x < 0.) { return; }` and a body whose
last `if` returns on one arm both give `return undefined;`'s value, and with no written result
type either beside a `return` with a value makes it `f32 | undefined`, as TypeScript infers it.
A bare `return;` where the result is a plain `f32` stays `TS8021 Function "f" returns f32 but
has a bare "return".`, as TypeScript's TS2322 refuses it. A function
with no result type that returns `undefined` and no value is refused too, since nothing says
what `T` is: `TS8021 "g" returns undefined and no value, so nothing says what its result is:
write a result type, ": T | undefined", or return a value on another path (Rule 8.19).`

**An optional parameter** (§14; change 0093, decisions D5 and D6). `x?: T` on a helper, a
method, a static function, a constructor, a local function, a function-typed parameter's type
(`f: (x?: f32) => f32`) and an arrow function written as an argument declares `x` as
`T | undefined` in the body, which treats it as it treats `x: T | undefined`. A call may omit
it: the omitted argument is the absent value, filled where the call is as a default is (§14),
so `far(h.t)` with `limit?: f32` passes `_opt_f32_(0.0, false)` as its second argument; a call
may write `undefined` for it. The arity sentence counts it as a default: `TS8019 "far" takes 1 to 2
argument(s), got 0.` An integer literal handed to an `i32 | undefined` takes the `i32` first
(`lim(1)` with `x?: i32`, §13). Four shapes are refused (`TS8020`), each on the parameter: an
entry point's, `An entry's parameters come from the pipeline, not from a call, so "w" cannot be
optional. Write "w: T".`; a kernel function's, `A kernel function's parameters come from the
host, not from a call, so "k" cannot be optional. Write "k: T".`; `x?: T = d`, `"k?: T = d"
gives "k" two fillers: a parameter is optional, or has a default, not both (TypeScript's
TS1015). Write "k?: T" or "k: T = d".`; and a required parameter after an optional one, `"x" is
required and follows the optional parameter "k": a required parameter cannot follow an optional
one (TypeScript's TS1016). Write "x?: T", or move it before "k".` In the editor TypeScript's
TS1015 and TS1016 give way to the compiler's `TS8020` (§49), and a hover is `f32 | undefined`
for an optional parameter and for an optional field. The old `TS8020` sentence, `Optional
parameter "x" is not supported: a shader value is always present, so there is no "absent" for
the body to test. Give it a default instead, "x: T = ...", which a call that omits it fills
in.`, is retired.

**A callback** (§14, Rule 8.18). A parameter `f: (x: f32) => f32 | undefined` takes a function
that returns `f32 | undefined` and a function that returns `f32`, as TypeScript assigns a
function with a narrower result. The copy made for the plain function wraps each result as
present: `sampleOr(ramp, …)` emits `sampleOr_ramp`, whose `let v = _opt_f32_(ramp(x), true);`
stands where `sampleOr_root` has `let v = root(x);`. A library can change a callback's type to
`T | undefined` and keep every callback that returns `T`. A parameter type that writes `x?: f32`
(change 0093) passes `f32 | undefined` for `x`, and a call of the parameter that omits `x`
passes the absent value, whatever the function handed over declares, `x: f32 | undefined` or
`x?: f32`. A function `plain(x: f32)` does not fit it, as TypeScript refuses that assignment:
`TS8003 "plain" takes f32 for argument 1, where "(x?: f32) => f32" passes f32 | undefined, so
it cannot be "f" of "apply".` An arrow function written in the call may write `x?: f32` with
the same meaning (decision D6); one that writes it where the type passes a plain `f32` is
refused, `TS8003 "x" is written f32 | undefined, and "(x: f32) => f32" passes f32.`, which
TypeScript accepts, a recorded divergence (Rule 7.2).

**Refused, each in one sentence with the edit to write.**

| Written | Sentence |
| --- | --- |
| `v * 2.`, `f(v)`, `return v` in a function returning `f32`, `xs[v]`, `p.x` on `p: P \| undefined`, where nothing narrowed `v` | `TS8003 "v" is "f32 \| undefined" here, and "*" takes an f32. Test it first, "if (v !== undefined)", or give the absent case a value, "v ?? 0.".` The phrase after `and` names the position: `argument 1 of "f" takes`, `the result here is`, `".x" needs`, `an index needs`. The remedy's value is the zero as the author writes it: `0.`, `0`, `false`, `vec2()`, `P()` |
| `if (v)`, `v && …`, `!v`, `while (v)`, `v ? a : b` | `TS8003 A condition is a bool, and "v" is "f32 \| undefined". Write "v !== undefined".`; for a `bool \| undefined`, `Write "v === true", or "v ?? false".` |
| `v!` | `TS8003 "v!" asserts that "v" is there, which a shader cannot check. Test it, "if (v !== undefined)", or give the absent case a value, "v ?? 0.".` |
| `undefined` where no optional is expected (`return undefined;` in a function returning `f32`) | `TS8003 "undefined" is the absent value of an optional type, "T \| undefined", and nothing here declares one (Rule 7.10). Write it where a "T \| undefined" is expected: a result, a local or a parameter declared so.`, on the statement for a `return`, where TypeScript puts its TS2322 |
| `x === undefined` on an `x: f32` | `TS8003 "x" is an f32, which is always there, so comparing it with undefined is never true. Declare it "f32 \| undefined" if it may be absent, or drop the test.` |
| `o?.m()`, `f?.()` | `TS8099 "?." before a call tests a function value, and a shader has none. Test the object first, "if (o !== undefined)", and call it there.` |
| `v ?? w` with `v: f32 \| undefined` and `w: i32` | `TS8003 "??" gives f32 from "v" and i32 from "w", and a value has one type.` (`v ?? 1` takes the literal as an `f32`, as an argument does, §13) |
| `x ??= d` on an `x: f32` | `TS8003 "??=" assigns an optional local or parameter when it is absent, and "x" is an f32.` |
| `h.k * 2.`, `return h.k` in a function returning `f32`, `let y: f32 = h.k`, `y = h.k`, `s += h.k`, `sqrt(h.k)`, `vec2(h.k, 1.)`, where nothing narrowed the path (change 0093) | `TS8003 "h.k" is "f32 \| undefined" here, and the result here is an f32. Test it first, "if (h.k !== undefined)", or give the absent case a value, "h.k ?? 0.".` A call or any other expression that gives an optional reads `"f(x)" is "f32 \| undefined" here, …, "if (it !== undefined)", …, "it ?? 0.".`; `if (h.k)` is the condition sentence with the path, and `h.k!` the `v!` sentence |
| `xs[0] * 2.` on an `array<f32 \| undefined, 4>` (change 0093) | `TS8003 "xs[0]" is "f32 \| undefined" here, and "*" takes an f32. Take it in a const first, "const x = xs[0]; if (x !== undefined)", or give the absent case a value, "xs[0] ?? 0.".` |
| `t?: texture_2d<f32>` as a field or a parameter (change 0093) | `TS8002 "t?" on "Q" would hold a texture_2d<f32> and a flag saying whether it is there, and an optional holds what a function-scope struct field may: a scalar, a vector, a matrix, an array with a size or a struct.`; `parameter "t?"` for a parameter |
| `w?: f32` on an entry point, `k?: f32` on a kernel function, `k?: f32 = 1.`, a required `x: f32` after `k?: f32` (change 0093) | `TS8020`, on the parameter: `An entry's parameters come from the pipeline, not from a call, so "w" cannot be optional. Write "w: T".`; `A kernel function's parameters come from the host, not from a call, so "k" cannot be optional. Write "k: T".`; `"k?: T = d" gives "k" two fillers: a parameter is optional, or has a default, not both (TypeScript's TS1015). Write "k?: T" or "k: T = d".`; `"x" is required and follows the optional parameter "k": a required parameter cannot follow an optional one (TypeScript's TS1016). Write "x?: T", or move it before "k".` |
| `plain(x: f32)` handed to `f: (x?: f32) => f32`; `(x?: f32) => …` handed to `f: (x: f32) => f32` (change 0093) | `TS8003 "plain" takes f32 for argument 1, where "(x?: f32) => f32" passes f32 \| undefined, so it cannot be "f" of "apply".`; `TS8003 "x" is written f32 \| undefined, and "(x: f32) => f32" passes f32.` |
| a struct with an optional field, or an array of optionals, as a binding, a module variable, a module constant, an override, an entry's parameter or result, or a kernel function's parameter (change 0093) | `TS8002 "U" holds "w: f32 \| undefined", a value and a flag saying whether it is there, which a local, a parameter, a function's result, a struct field or an array element may hold; a binding may not. Carry a u32 flag beside the value, "f32".`, the position phrase and the path as above |

Each refusal is one diagnostic in the editor too (§49): TypeScript's TS18048, TS2532 and
TS2538 at an un-narrowed read give way to the compiler's `TS8003`, its TS1015 and TS1016 at an
optional parameter to the compiler's `TS8020` (change 0093), and a hover is
`f32 | undefined` in both halves, for an optional field and an optional parameter too.

**The host** (§64, Rule 8.21). An optional value has no host value in this change, and neither
has a struct with an optional field, an array of optionals or an optional parameter (change
0093, decision D7): an exported helper that takes or returns one is declared `never` in the
host view, with the reason naming the parameter or the field (`its result: field R.w: an
optional value, f32 | undefined, has no host value yet`). `reflect()` is
unchanged, since no binding may hold one. A host mapping such as `number | undefined` is a
later proposal (change 0088, decision D4).

**What it does not change.** `xs.find(p)` stays refused (§63) and `m.get(k)` keeps its `has`
guard (§74); an optional in a binding, a module variable, a module constant, an
override, an enum member, a `Map` value or a `Record` value, and `x?: T` on an entry point or
a kernel function stay refused (change 0093); a host value for an optional is a later
proposal. NaN keeps its meaning: a present `f32` may hold one.

The complete examples are `examples/gallery/optional-values/optional-values.shade.ts`, a function result, a local
declared absent and assigned on one path, a callback result through a function-typed parameter,
`??` on two optionals, `?.` on an optional struct and an inferred result, and
`examples/gallery/optional-fields/optional-fields.shade.ts` (change 0093), a struct with an optional field and an
`f?: T` field built in a function and read through `??`, `?.` and a narrowed member path, an
`array<f32 | undefined, 4>` filled on some indices and folded in a loop, and a helper with
`limit?: f32` called with and without it; both are on the compile gate on Tint and WebGL2, with
their emit goldens in `examples/__emit-goldens__/`.

## 77. The subgroup built-in functions: `subgroupAdd` and the twenty beside it

Change 0117 puts the 21 subgroup built-in functions of WGSL's `subgroups` extension on this
surface, with WGSL's own names and signatures, and the two built-in values WGSL added beside the
pair of §50: `builtin<"subgroup_id">` and `builtin<"num_subgroups">`, both `u32`, both compute
inputs. A subgroup is the set of invocations a device runs together in lockstep, between the
adapter's `subgroupMinSize` and `subgroupMaxSize` wide; a subgroup function reads or folds the
values of every lane of it in one instruction, with no workgroup memory and no barrier. The use
#536 asked for is a fold before an atomic: one `atomicAdd` per subgroup instead of one per lane.

```ts
"use typeshade";

declare const src: storage<array<u32>>;
declare const bins: storage<array<atomic<u32>>, "read_write">;

@compute([64])
export function main(gid: builtin<"global_invocation_id">): void {
  const v = subgroupAdd(src[gid.x]); // the subgroup's sum, in every lane
  if (subgroupElect()) {
    atomicAdd(bins[0], v); // one atomic per subgroup instead of one per lane
  }
}
```

```wgsl
enable subgroups;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let v = subgroupAdd(src[gid.x]);
  if (subgroupElect()) {
    _ = atomicAdd(&bins[0], v);
  }
}
```

**The names.** Every name is WGSL's (Rule 2.1(a)); no TypeShade spelling is added, so §9.3 does not
change. The signatures come from Tint's overload table through the overlay (Rule 12.7, change
0017), in a new family `subgroups`, so the editor's declarations and the compiler's typing are one
table: `subgroupAdd(x)` on a `vec3u` is a `vec3u` in both halves, and a `bool` argument is refused
by both. The `f16` instances of each row stay out, as Rule 4.7 keeps them out of every family.

| Group | Names | Takes | Gives |
| --- | --- | --- | --- |
| reductions | `subgroupAdd`, `subgroupMul`, `subgroupMin`, `subgroupMax` | an `f32`, `i32` or `u32`, or a vector of them | the same type: the fold of every lane's value |
| bit reductions | `subgroupAnd`, `subgroupOr`, `subgroupXor` | an `i32` or `u32`, or a vector of them | the same type |
| scans | `subgroupExclusiveAdd`, `subgroupInclusiveAdd`, `subgroupExclusiveMul`, `subgroupInclusiveMul` | an `f32`, `i32` or `u32`, or a vector of them | the same type: the fold of the lanes before this one, without or with it |
| votes | `subgroupAll(p)`, `subgroupAny(p)` | a `bool` | a `bool`: whether every lane's, or any lane's, `p` is true |
| ballot | `subgroupBallot(p)` | a `bool` | a `vec4u`: one bit per lane, lane `i` at bit `i % 32` of word `i / 32` |
| election | `subgroupElect()` | nothing | a `bool`: true in exactly one lane |
| broadcasts | `subgroupBroadcast(x, lane)`, `subgroupBroadcastFirst(x)` | a scalar or vector of `f32`, `i32` or `u32`, and a lane written as a number in the call | the named lane's `x`, or the first active lane's |
| shuffles | `subgroupShuffle(x, lane)`, `subgroupShuffleDown(x, delta)`, `subgroupShuffleUp(x, delta)`, `subgroupShuffleXor(x, mask)` | the same, and a `u32` lane or delta computed at run time | lane `lane`'s `x`, lane `id + delta`'s, lane `id - delta`'s, lane `id ^ mask`'s |

A bare integer literal in a lane position is a `u32`, as WGSL materialises it there (§10): the
WGSL for `subgroupBroadcast(x, 3)` is `subgroupBroadcast(x, 3u)`. `subgroupBroadcast`'s lane is a
const-expression in WGSL (Tint: `must be a const-expression`), so it is written as a number in the
call; a lane computed at run time is `subgroupShuffle`'s.

**The capability.** A call derives `subgroups`, as the four built-in values do (§50): WGSL refuses
the call without `enable subgroups;` (Tint: `cannot call built-in function 'subgroupAdd' without
extension 'subgroups'`), so the use is the declaration. The WGSL writer emits the directive,
`reflect().requiredFeatures` carries `subgroups`, and the compile gate requests the host feature
from the modules themselves, which is how `examples/gallery/subgroup-reduce/subgroup-reduce.shade.ts` compiles on its
Tint. A function the file declares under one of the names is the file's own (Rule 9.5), is called
as such and derives nothing. The string directive `"enable subgroups";` stays for a file that
reads no subgroup value and calls no subgroup function.

**The stage and the control flow.** A subgroup function is a fragment or compute call: a vertex
entry that reaches one is refused with `WGSL allows a subgroup built-in function in a fragment or
compute stage only.`, over the call graph as a barrier's rule is. `subgroup_id` and `num_subgroups`
are compute inputs; on a fragment entry the front end refuses them (`TS8025`) where Tint says `only
valid as a compute shader input`. And every invocation of the subgroup has to reach the call
together: WGSL's `subgroup_uniformity` rule refuses the call where one may not, and §54's walk
states it first, with the value the invocations do not share:

```
error[TS8052] subgroupAdd() is reached under "gid" (@builtin(global_invocation_id)), and every
invocation of the subgroup has to reach it together: WGSL's subgroup_uniformity rule refuses the
call where one may not.
```

Under a uniform, a constant or an override the call compiles, as Tint accepts it. The right side of
`subgroupElect() && subgroupAny(p)` is reached by one lane and refused the same way, measured on
Tint. A lane past the end of an array contributes an identity instead of returning early, as the
example does: an early `return` is a lane the fold cannot wait for.

**One invocation, on GLSL ES 3.00 and on the CPU oracle (Rule 11.21).** GLSL ES 3.00 has no
subgroups, and the oracle runs invocations one after another. Both give a subgroup the meaning of
one invocation, by decision D1 of change 0117 (the alternative was failing the GLSL emit closed, as
§50 did until this change): `subgroup_size` is `1u`, `subgroup_invocation_id` is `0u`,
`subgroup_id` is `local_invocation_index`, `num_subgroups` is the workgroup's invocation count,
and each function gives the value it gives a subgroup of one lane, with `x` the lane's argument:

| Function | Value |
| --- | --- |
| `subgroupAdd`, `subgroupMul`, `subgroupMin`, `subgroupMax`, `subgroupAnd`, `subgroupOr`, `subgroupXor` | `x` |
| `subgroupInclusiveAdd`, `subgroupInclusiveMul` | `x` |
| `subgroupExclusiveAdd` | `0` of `x`'s type |
| `subgroupExclusiveMul` | `1` of `x`'s type |
| `subgroupAll(p)`, `subgroupAny(p)` | `p` |
| `subgroupBallot(p)` | `vec4u(u32(p), 0, 0, 0)` |
| `subgroupElect()` | `true` |
| `subgroupBroadcast(x, lane)`, `subgroupShuffle(x, lane)` | `x`; a `lane` other than 0 is a `target` row |
| `subgroupBroadcastFirst(x)` | `x` |
| `subgroupShuffleDown(x, delta)`, `subgroupShuffleUp(x, delta)`, `subgroupShuffleXor(x, mask)` | `x`; a `delta` or `mask` other than 0 is a `target` row |

The GLSL writer rewrites each call to that value before any pass reads a call by its name
(`src/core/passes/subgroups-one-lane.ts`), and the folder then does what it does with any
constant: `subgroupExclusiveAdd(x) + x` is `x`. The oracle's own table gives the same values
(`src/core/cpu-runtime.ts`), and a debug run's resolver the same four built-in values
(`docs/debugging.md`). The GLSL for the example above is the lane's own value and one atomic per
invocation, which sums to the same total: an integer sum has one value in any order. The
determinism report (§38) lists what the meaning cannot keep:

- a reduction or a scan on a float is an `order` row: the device folds its subgroup in its own
  order, which differs by device and by subgroup size, and the two tiers fold one lane;
- a broadcast or a shuffle on a float whose lane argument is not 0 is a `target` row: it reads a
  lane the two tiers do not have. A read of lane 0 is not listed, since that is the lane they
  have, and `subgroupBroadcastFirst` reads it. An integer read differs the same way and is not
  listed, since the report is by float kind (§38); change 0117's record carries that as an open
  deviation;
- `subgroupMin`, `subgroupMax`, the bit folds, the votes, the ballot, the election and every
  integer fold have one answer in any order and are not listed.

Whether a device may report a subgroup size of 1 is not verified (#536's open point). The rule does
not claim it may: the one-lane meaning is TypeShade's for its own tiers, recorded as a divergence,
and the WebGPU tier runs the device's.

**The refusals, in both halves (Rules 12.1, 12.5 and 12.7).** Each is one sentence at the argument
or the call; the editor refuses the same programs over the generated declarations.

| Program | Refusal |
| --- | --- |
| `subgroupAdd(p)` on a `bool` | `TS8003 subgroupAdd takes an f32, i32 or u32, or a vector of them; got bool.` |
| `subgroupAnd(x)` on an `f32` | `TS8003 subgroupAnd takes an i32 or u32, or a vector of them; got f32.` |
| `subgroupAll(x)` on an `f32` | `TS8003 subgroupAll takes a bool; got f32.` |
| `subgroupAdd(x, x)` | `TS8019 subgroupAdd expects 1 argument(s), got 2.` |
| `subgroupBroadcast(x, i)` with `i` a parameter | `TS8003 subgroupBroadcast's lane is a number written in the call (a const-expression in WGSL). For a lane computed at run time write subgroupShuffle(e, id).` |
| `subgroupShuffle(x, i)` with `i` an `f32` | `TS8003 subgroupShuffle's lane must be a u32; got f32.` |
| a vertex entry that reaches a subgroup call | `WGSL allows a subgroup built-in function in a fragment or compute stage only.` |
| a call under a value the invocations do not share | `TS8052`, the sentence above (§54) |
| `builtin<"subgroup_id">` on a fragment entry | `TS8025`, naming the compute stage |

**Measured on Tint** (Chrome for Testing 153, SwiftShader, 2026-11-02, Rule 13.3): every function
and the four values compile under `enable subgroups;`; a call without the directive is refused;
a broadcast lane that is not a const-expression is refused and an `i32` literal lane accepted; a
call under a non-uniform branch is refused and under a uniform one accepted; `subgroupAny` on the
right of `&&` after `subgroupElect()` is refused; `subgroup_id` and `num_subgroups` on a fragment
entry are refused.

**What this does not reach**, by change 0117's section 6: the four `quad*` functions (a quad is
four invocations of a fragment block, and a one-lane meaning for a swap says nothing true), the
`subgroupMatrix*` family and `subgroup_matrix` types (a separate extension on its own types),
`@subgroup_size` (`subgroup_size_control`, which the gate's adapter does not offer), and a fold
the compiler emits on its own. `docs/performance.md` holds the measurement a proposal for the
last would start from.

`examples/gallery/subgroup-reduce/subgroup-reduce.shade.ts` is the complete example: an integer fold before an atomic,
with `subgroup_id` and `num_subgroups` on the entry, on the compile gate on Tint. It is not drawn
on the gallery, because the gallery draws a render pair and this entry is a compute entry (Rule
11.3). The entry runs on WebGL2 as its pass program (Rule 8.24, change 0054), with a subgroup of
one lane (Rule 11.21). Its GLSL lowering for `compile()` is not supported yet on the WebGL2 tier
(Rule 10.5).

## 78. A numerical contract: `numerics(["finite-math"], f)`

<!-- doc-refs: skip — the title above, which change 0131 keeps (decision 2), names the construct it removed -->

Change 0131 removed the numerical contract of change 0107. No source construct opts a function
into a floating-point rewrite (Rule 11.22): the `numerics(...)` call, the `numerics` option of a
stage call and `TS8078` are gone. The section keeps its number and its title, so that change 0107 <!-- doc-refs: skip — a retired code, named as retired -->
and change 0131 cite a section that exists.

**The rule.** The default `-O2` folds only the float identities that hold for every value, NaN and
infinities included (`x * 1`, `x / 1`, `-(-x)`), and `x + 0` and `0 + x` to `x`, which ignores the
sign of a zero, as WGSL §15.7.2 permits (decision 4 of change 0107). The optimizer applies a
rewrite that a NaN, an infinity or the sign of a zero can observe only where it proves that the
operands are in the domain where the rewrite gives the CPU oracle's bits. It applies no rewrite
that changes the rounding of `f32` arithmetic (reassociation, distribution, factoring).

**The rewrites a proof can admit.** Five rewrites on `f32` give the oracle's bits when every
operand is finite and not NaN, apart from the sign of a zero. The compiler may apply each one once
it can prove that domain. No value-domain analysis exists yet, so it applies none of them today:

| Rewrite             | Result | What breaks it                    |
| ------------------- | ------ | --------------------------------- |
| `x * 0`             | `0`    | `x` NaN or infinite               |
| `0 * x`             | `0`    | `x` NaN or infinite               |
| `x - x`             | `0`    | `x` NaN or infinite               |
| `mix(a, b, 0)`      | `a`    | `b` NaN or infinite               |
| `mix(a, b, 1)`      | `b`    | `a` NaN or infinite               |

**Before and after.** Before change 0131, an author wrote:

```ts
const tick = numerics(["finite-math"], function tick(base: vec3f, x: vec3f, spread: f32): vec3f {
  return mix(base, x, 0.0).add(spread * hash12(base.xy));
});
```

After it, the same function is written with no wrapper:

```ts
"use typeshade";

function hash(p: vec2f): f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

function tick(base: vec3f, x: vec3f, spread: f32): vec3f {
  return mix(base, x, 0.) + spread * hash(base.xy);
}

@fragment
export function fs(p: builtin<"position">): vec4f {
  return vec4f(tick(p.xyz, p.zyx, 0.5), 1.);
}
```

The emitted `mix(base, x, 0.0)` stays until the compiler proves `base` and `x` finite. An author
who knows the operands are finite and wants the fold now writes `base` in the source.

**What an author sees.** A leftover `numerics(...)` call is an unknown function: `TS8004` in
`compile()` and in the editor alike (Rule 12.7), with the cascade any unknown function gives. A
leftover `{ numerics: [...] }` on `vertex`, `fragment` or `compute` is one `TS8028`, as any other
option is (§3). `workgroup_size` takes no options, so a third argument to it is one `TS8028`. The
determinism report (§38) has no `contract` row.

## 79. A function or a global that the host's shader text supplies

A map or engine library adds its own shader text to a shader before it compiles it. A shader that
runs there calls a function of that text: the author knows its name and its signature and has no
body. A bare `declare function` says so (Rule 6.12, change 0209), and the compiler writes the call
and no definition. For a global, such as a loose uniform of that text, `declare const u_gain:
extern<f32>;` says so, and the compiler writes the read and no declaration.

```ts
"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut {
  pos: builtin<"position">;
}

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
```

The body of the GLSL `main` is:

```glsl
vec2 p = a_p;
vec4 _seq0 = hostProject((p * u_gain), 0.0);
gl_Position = _seq0;
```

The WGSL holds the same call and the same read. `reflect().requires` lists `hostProject` and
`u_gain`, each with its spelling on each target: the function with its parameter types and its
result type, the global with its type.

**Joining the texts.** The join is a step of the build, and the page receives one finished text:

```ts
// build script
const { module, wgsl } = compile(source);
const vertex = emitGlslFragment(module, "vertex", { entryPoints: true });
const glslText = [...vertex.preamble, GLSL_PRELUDE, vertex.source].join("\n");
const wgslText = `${wgsl}\n${WGSL_PRELUDE}`;
```

GLSL ES 3.00 needs a declaration before its use, so the host's GLSL goes between the header and the
source. `compile().glsl.vertex` holds its header, and it does not compile alone. WGSL reads
module-scope declarations in any order, so the host's WGSL goes after the text, and it declares
`fn hostProject(p: vec2<f32>, height: f32) -> vec4<f32>`. For `u_gain` it holds a module-scope value
of that name (`const`, `override`, `var<private>` or `var<uniform>`). The host's GLSL declares it
too, for example `uniform float u_gain;`.

**The name is the contract.** No pass renames it, `mangle()` and `obfuscate()` among them. Where a
target reserves or predeclares it (`ref` in WGSL, `smooth` in GLSL, `sin`), that target spells it
with `_` after it, and the host defines that spelling. A name that WGSL cannot spell is refused. A
name that only GLSL cannot spell (`a__b`) gives no GLSL, with a `TS8015` warning.

Another name of the module that meets it gives way, one that the compiler makes among them: a generic
copy `g_f32`, an enum member `E_A`, a static `C_s`, a member `N_f`, `C_m` or `C_new`. The exception is
a name that the compiler cannot change, such as an entry's or a binding's: it is refused.

**The types.** A parameter and a result are `f32`, `i32`, `u32`, `bool`, or a vector or matrix of
them; a result may also be `void`. A struct, an array, a texture and a sampler are not supported
yet: pass the fields or the elements. `f64` is refused: declare the parameter `f32` and pass
`f32(x)`.

A function with a value constructor's name (`f32`, `vec2`, `array`) is refused, since a call of it
builds a value and never reaches the host.

**A global.** The type of an `extern<T>` is one of the types of a parameter. It is read-only: an
assignment, `+=`, `++` or a write of a component is `TS8005`. `declare let`, `group<G, extern<T>>`
and an initializer are refused. `extern<T>` marks a `declare const` only: it is no type of a local
variable, a parameter, a result or a field. A read of it in a module constant, a module variable's
initializer or an `override` default, and its name as an array size, are refused. Its uniformity is
unknown. A wrapper inside it (`extern<uniform<f32>>`) is refused: it takes the type alone. In a file
that declares its own type named `extern`, a `declare const x: extern<T>` is refused.

**Where it stands.** A shader file declares it at its top. It may be exported and imported (§68). Two
files that declare one name with one signature, or one type, declare one symbol. A function is only
called: passing it as a value is not supported yet. A module constant, a module variable's
initializer and an `override` default cannot call it.

**What the compiler assumes.** A host function can have an effect, read and write the host's state,
use a derivative or discard. So each written call runs where it is written, as often as it is
written and in order: `h(x) + h(x)` calls twice, and a call whose result is not used still runs.
A read of an `extern<T>` is not merged with a read across a host call, which can write it. A
derivative under a branch is not moved before it when a host call runs between the read and that
place.
Write `const q = h(x);` for one call. In a loop condition the call may be one side of the comparison,
as a call of a function that writes may (§26): `i < count(p)` and `depth(q) > 0.` compile, and
`while (more(p))` is `TS8006`. A call in a loop update is not supported yet: call it at the end of
the body. A loop that holds a host call does not become a kernel (§65). The host function does not
touch what the module declares. The
compiler cannot see a derivative inside it, so a call under non-uniform control flow gets no
diagnostic, and WebGPU refuses the joined text where the function takes one.

**Refused at the declaration.** Each of these has its own sentence: an optional parameter, a
default, a rest parameter, a type parameter, a second signature, a `declare` inside a `namespace`,
a stage attribute, two names with one spelling (`ref` and `ref_`), a duplicate parameter name, and
a name that the same file also declares or imports. The same holds when an imported file supplies a
function and this file declares an entry, a binding or an `override` of that name. A union and a
function type are not a parameter or a result type.

**Running it on the CPU.** A test gives the implementation of each host symbol in `externs`, by
its authored name: a function for a `declare function`, a value for an `extern<T>`.

```ts
import { compile } from "typeshade";

const source = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;
interface VsOut { pos: builtin<"position">; }
@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
`;

const compiled = compile(source, {
  externs: { hostProject: (p, height) => [p[0], p[1], height, 1], u_gain: 2 },
});
compiled.eval("vs", [[0.5, 0.5]]); // { pos: [1, 1, 0, 1] }
```

`compileModule()`, `compileModuleJs()` and `startDebugSession()` take the same option, and
`startDebugSessionFromConfig()` takes it in its third argument, beside `consoleSink`, since a launch
configuration is data and holds no function.

- A value is a host value of Rule 8.21: a number, a boolean or a tuple, a matrix as a flat
  column-major list. A global keeps one value: `compile()`, `compileModule()`, `compileModuleJs()`
  and a debug session check and copy it when they are called. To run with another, call again.
- A host function gets fresh copies of its arguments. Its result is checked against the declared
  type and rounded to `f32`. A result of the wrong shape, kind or range is a `TypeError`, such as
  `The implementation of "hostProject" must return vec4: got an array of length 3.` An argument is
  typed `never` in a function with no annotation: to use an array member of one, annotate it, as in
  `(v: number[]) => v.length`. The result of
  a `void` function is ignored. An error that the function throws reaches the caller.
- Each call runs where it is written, in order, once, as on the GPU. So a function that returns
  another value at each call shows each of them.
- A missing implementation is no diagnostic. A run of a function that can reach the symbol throws
  before its first statement: `Cannot evaluate "vs": it uses "hostProject", which the host
  supplies. Pass an implementation: compile(source, { externs: { hostProject: (p, height) => … } }).`
  A function that reaches no such symbol runs.
- A key that no file of the program declares is a `TypeError`, and so is a function for a global or
  a value for a function. A name that a file declares and the program does not use is taken, so one
  table serves every shader that imports one library of declarations.
- `externs` reads the object's own enumerable properties, so the methods of a class instance do not
  count.
- `eval` passes arguments to a host function in its own precision, `f64` by default, and only a
  result is rounded to `f32`.
- A host function that calls into the same CPU module shares that module's variables.

**Which host runs it.** A host that compiles the emitted text itself runs it: it joins the two
texts in its build, as above. The CPU run takes `externs`. `typeshade/runtime` does not take the
host's shader text yet, since it makes its shader modules from the manifest's text. So
`packModule()` and the bundler plugin take the module, the manifest lists each symbol in
`requires` (§69), and each build (`typeshade sync` too) notes each symbol and its line.
`device.load()`, the call of an entry through an import (§67) and `createComputeRunner()` refuse
the program with the same words, on WebGPU, WebGL2 and the CPU, before they make anything. A
program that declares a symbol and has no function that uses it loads.

**Not supported yet.** `compile().glsl.library` for a module that uses a host symbol, and the load
of such a program by `typeshade/runtime`.

A misspelled name compiles: `compile()` cannot know what the host's text holds. Compare
`reflect().requires` with the host's text, or the driver reports an undeclared name.

