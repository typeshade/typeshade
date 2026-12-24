# The owner's decisions

This file records the decisions the owner (Seungup) made about what TypeShade is. Each entry
holds the owner's own words, the date, and what the decision means for the work. Every agent
and every person reads this file before any other document of this repository.

## Precedence

1. An entry here takes precedence over every other document of this repository, including
   `docs/language-design.md`, `docs/roadmap.md`, `docs/dx.md`, `AGENTS.md` and the proposals in
   `changes/`.
2. Where another document can be read against an entry, the entry holds, and the other document
   is the one to fix.
3. Only the owner adds, changes or removes an entry, in the conversation. An agent records the
   owner's words and the date in a pull request that changes this file only.
4. A proposal, a review finding or an agent's recommendation does not change an entry. A review
   finding that an entry makes costly is recorded as a cost of the entry. It is not a reason to
   choose otherwise.

## Entries

### OD-1. TypeShade is a language of its own that borrows TypeScript's syntax

- Date: 2026-11-09. The same idea opens `docs/language-design.md` §1.8: "TypeShade is a language
  of its own."
- The owner's words: "typeshade는 하나의 언어인데 … 언어예요. 라이브러리가 아니라"; "이미 use
  typeshade 지시어가 들어가고 자체 컴파일러도 가지고 있는데"; "타입스크립트 문법을 차용한거지
  그대로 쓰는 언어가 아니라니까요? vue, react도 똑같은데".
- What it means:
  - A `"use typeshade"` file is read by TypeShade's own compiler and language service.
  - Whether a TypeScript tool (`tsc`, prettier, typescript-eslint, esbuild, Bun, a bundler)
    accepts a form is not a criterion for the language.
  - Support for the language's own syntax in those tools is the project's work, as it is for
    Vue single-file components and JSX. It is never a reason to change the language.
  - "Ordinary TypeScript" (`docs/roadmap.md`) means TypeScript's way of writing. It does not mean
    that the TypeScript toolchain accepts the file.

### OD-2. An entry's stage is written `@vertex`, `@fragment` or `@compute`

- Date: 2026-11-09.
- The owner's words: "typeshade 예제가 지금 @vertex 이걸 vertex(…) 이렇게 바뀌었는데, 의도한게
  아닌데"; "vertex, fragment, compute 라는 고정 함수명을 쓰는게 이해가 안되는거예요"; "vertex
  fragment 도 그렇게 하라고 했는데".
- What it means: an entry point carries the language's own attribute, `@vertex`, `@fragment` or
  `@compute([…])`. A stage is not a call of a fixed function name (change 0111 D1), not a type of
  the return value, and not inferred from the signature.

### OD-3. The language stays small; the compiler's work is not pushed onto the author

- Date: 2026-11-09.
- The owner's words: "나는 가능한 이런 언어 레벨에서 계속 추가되는게 싫습니다. 인지적으로
  공부해야할게 계속 늘어나잖아요. 가능한 다 없애는게 맞아요. 컴파일러가 해야하는일인데, 왜 자꾸
  사용자에게 밀어붙이는건지".
- What it means:
  - A construct exists only for what the author must state and the compiler cannot know.
  - An optimization, a tuning parameter or a validation the compiler can satisfy by rewriting is
    the compiler's work.
  - A construct that the compiler could replace is removed (proposals 0131 and 0132 apply this
    to `numerics` and `diagnostic`).

### OD-4. Show the owner what changes before the owner decides

- Date: 2026-11-09.
- The owner's words: "결정하는거 지금 나한테 안보여주고 결정내려달라는게 말이 안되잖아. 알려줘야지
  내가 확인하지"; "또 어떻게 했는지 얘기도 안해주고 머지 승인 요청은 너무 그런데?".
- What it means: before the owner decides on a proposal or a merge, the agent shows what the
  change does, with one example before and after, and the options with their costs.
  `CLAUDE.md` (Merging) carries the procedure.
- Addition, 2026-12-05: OD-14 changes when the owner is shown a change. For the cases of OD-14
  (a fix that follows an existing rule or entry, the words of a diagnostic, a proposal whose
  questions the owner answered, a ceiling rise inside an implementing pull request), the agent
  shows the change after the merge, in the report. For what stays with the owner (OD-14), the
  agent shows it before the owner decides, as this entry says.

### OD-5. An object is passed as JavaScript passes it, with no qualifier; an entry's I/O stays in the type

- Date: 2026-11-09 for the entry's I/O. 2026-11-16 for a parameter, which replaces what the entry
  said on 2026-11-09 (below).
- The owner's words, 2026-11-16: "ps는 old next 아닌 레퍼런스로 받는 개념이 아닌가? 복사로 받아..?
  왜? 배열은 기본적으로 포인터아닌가"; "룰 8.8을 바꿔야겠는데요. Object는 모두 레퍼런스 바이 벨류
  형식으로 가도록? In/out를 없애고 아에 언어 수준에서 자체적으로 포인터를 처리할까요". Shown the
  seven points of proposal 0142 with a recommended answer for each, the owner answered
  "진행하세요".
- What it means:
  - A struct, an instance of a class and an array behave as a JavaScript object does: a function
    that writes its parameter changes the caller's object. A number, a `bool`, a vector and a
    matrix are values.
  - The author writes no `@inout` and no `@out`. The compiler finds which parameters a function
    writes and passes them as the target needs (OD-3, OD-9).
  - A program never runs with a meaning JavaScript would not give it. A form the compiler does
    not implement yet is refused, and the diagnostic says so (OD-9).
  - Proposal 0142 carries the rule text and the stages. Until its first stage is implemented,
    the compiler still reads `@inout` and `@out`, and `docs/language-design.md` still describes
    them; that is the proposal's work, and no reason to keep the qualifiers.
  - An entry's built-in values and inter-stage values stay in the type: `builtin<…>` and
    `location<…>`.
  - Scope, decided 2026-11-09: asked whether this entry also requires every inter-stage value to
    write `location<…>`, the owner chose "생략 허용 (A)". An input or output with no attribute
    (`uv: vec2`) is allowed, and `location<n, T>` stays for a fixed number or an option.
- Replaced, 2026-11-09 to 2026-11-16: the owner's words then were "inout, in, out 이런건 지금 앞에
  따로 쓰는데 왜 타입으로 바꿔야해?", and the entry said that a parameter the function writes back
  to its caller is written `@inout a: f32` or `@out c: f32` before the parameter, not as a type
  (`inout<T>`, change 0111 D4), and that every other parameter is a value. The choice of the
  written form over the type form no longer has a subject: there is no qualifier to place.
- Cost recorded: a call does not show whether it changes its argument, as in JavaScript. `@out`'s
  promise "written whole" is gone, so the compiler must infer where an upload can be skipped.
- A number or a vector that a function gave back through `@inout` or `@out` (`@inout a: f32`) is
  returned as a value instead, as JavaScript writes it: `[a, b] = order(a, b)`. The agent
  proposed this on 2026-11-16 as what follows from removing the qualifiers, and reported it to
  the owner; proposal 0142 records it as its decision 8.
- Addition, 2026-12-03: how the sentence "A program never runs with a meaning JavaScript would
  not give it." reads for a number. Proposal 0168 (in draft) asked this as its question 1, with
  two readings. The narrow reading: the entry's subject is how an object is passed. The broad
  reading: the sentence holds for every value, a number included. The agent gave no
  recommendation. The owner asked why: "정답이 없는 이유는". The agent listed these facts: the
  entry's subject is how an object is passed; every f32 operation already differs from
  JavaScript's f64 value; the owner's decision of 2026-11-17 (Amendment A8 of change 0134);
  decision D8 of change 0156. The agent's inference was that the existing decisions fit the
  narrow reading. The agent asked "좁은 읽기로 기록할까요?", and the owner answered "예".
  - The sentence is about how an object is passed.
  - A number's value on the device may differ from JavaScript's f64 value.

- Addition, 2026-12-07, after the first review of the entries (OD-16;
  `docs/reviews/2026-12-owner-decisions-review.md`, OD-5). The review listed six costs. The largest:
  proposal 0142 has merged its stage 1 only, and 25 places of `src/` refuse a form with the words
  "change 0142, stage 2" or stage 3. The owner asked for the agent's recommendation ("추천"). The
  agent recommended to keep the entry and to change the order of the work. The owner answered
  "추천대로".
  - The entry stands as it is. The qualifiers do not return.
  - Stages 2 and 3 of proposal 0142 come before the closure of the other gaps of OD-12.
  - The cost of the inference that skips an upload is measured when stage 3 is implemented, and
    the agent reports it. `docs/cpu-inout-benchmark.md` measures a form that was removed.

### OD-6. Nothing is released yet: the bundled builds were tests

- Date: 2026-11-09.
- The owner's words: "아직 정식 릴리즈 전이라 문제 없음 테스트용으로 한것뿐이라". The owner said this when
  asked whether the two published builds that bundle the compiler, vscode-typeshade 0.3.0 on the
  Marketplace and `@typeshade/mcp` 0.1.0 and 0.1.1 on npm, count as releases for Rule 13.10.
- What it means:
  - TypeShade has no official release yet. The `typeshade` package on npm holds only the
    placeholder `0.0.0`.
  - The bundled builds were for testing. A change of meaning or a refusal owes no warning release
    because of them (Rules 13.9 and 13.10).
  - The `## [0.1.0]` heading of `CHANGELOG.md` does not make a release.

### OD-7. A number's type is inferred from its uses; there is no default type to learn

- Date: 2026-11-09.
- The owner's words: "자동추론으로", confirmed as: the compiler infers a number's type from every
  place it reaches (a function's result from the places that call it, a value passed on from the
  place that receives it), and where nothing decides, the compiler chooses without asking the
  author. Asked whether to record this as an entry, the owner said "기록".
- What it means:
  - An author writes a number as a number. The compiler gives it the type its uses need.
  - No default type is part of the language for an author to learn. Where no use decides, the
    compiler's choice is `f32` (the owner's choice, 2026-11-09, proposal 0134 question 5).
  - A value that one use makes an integer and that `/` divides is refused, not silently divided
    as integers (the owner's choice, 2026-11-09, proposal 0134 question 6).
  - Proposal 0134 records the full design.

### OD-8. A `"use typeshade"` file can carry a decorator that a library declares

- Date: 2026-11-11. The owner said this in the session that designs the game engine of
  `typeshade/radiance`, after the agent showed that the compiler refuses `@entity` and `@system`
  in a `"use typeshade"` file with `TS8028`.
- The owner's words: "use typeshade 안에서도 radiance import해서 사용한다거나 extends 한다거나, 뭐
  추가 데코레이터를 지원한다거나.."; "shade.ts 안에 커스텀 데코레이터 지원도 추가되어야할 것
  같습니다. 확실히 좋은 방향으로 만드려면"; "앞으로 당신이 만든 자체 엔진이 강력해지려면".
- What it means:
  - The language is to accept a decorator that is not one of the compiler's own attributes, when
    a library declares it. Rule 6.7 says today that a decorator outside its list must be
    refused. A proposal changes that rule before any code changes.
  - The compiler learns no name of a library. A name such as `entity` or `system` belongs to the
    library that declares it (`docs/dx.md`, principle 7). A decorator that nothing declares is
    still refused.
  - The owner has not yet said what a declared decorator does. The agent showed two readings on
    2026-11-11: the compiler records the decorator and reports it to a tool, or the compiler
    runs it to change the code. The proposal shows both with their costs against OD-3, and the
    owner decides there.

### OD-9. A TypeShade program need not translate one-to-one into a target language

- Date: 2026-11-16. The owner said this while the agent explained which forms of a reference to
  an object WGSL can express (proposal 0142, in draft).
- The owner's words: "제가 얘기하고 싶은건 typeshade로 작성된 코드가 1:1로 다른 언어로 번역될
  필요가 없다는거예요."; "어차피 컴파일러 수준에서 결정 가능하지 않나? 언어가 불가능인게 아니라
  구현부가 없어서 현재로써 안되는건 아니고?"; "아니 어차피 컴파일되면 힙이고 뭐고 필요없지
  않아?". The agent wrote the meaning below and asked whether it was right; the owner answered
  "네 맞아요".
- What it means:
  - TypeShade says what a program means. WGSL, GLSL and the CPU code are what the compiler
    produces from it.
  - That a target language has no construct for a form is not a reason for the language to
    refuse the form. The compiler rewrites it: more than one copy of a function, a struct taken
    apart, a tag and a branch, or any other code with the same result.
  - A form is refused for one of two reasons only. The compiler does not implement it yet, and
    the diagnostic says so. Or no compilation can give it its meaning.
  - Cost recorded: the emitted code does not have to look like the source, so the size of the
    emit and the debugging of it are the compiler's work.
- Addition, 2026-11-17. The owner said this while the agent explained proposal 0114's stage S5
  (pull request #1351). The owner's words: "언어랑 매칭이 1:1 로 꼭 TS -> WGSL , TS -> GLSL 이렇게
  가는건 맞는데 무조건 1:1로 매칭될 필요는 없다는거예요 … map 이라던가, set 같은 구현체라던가
  그런거 얘기하는거예요"; "class 가 무조건 struct 로 변환되어야할 필요도 없고, function 이나, 그런게
  꼭 무조건 함수 형태로 존재할 필요도 없지요 컴파일단계에서 결정적으로 처리될 수 있는게 있다면 모두
  생략하고 단순한 const 값으로 사용될 수도 있고요"; "in/out 이 사라졌다고 컴파일된곳에서 ptr 이
  사용되지 않아야할 이유도 없어요. 컴파일 단계에서 최적화가 일어날 수도 있는데 말이죠". The agent
  wrote the meaning below and asked whether it was right; the owner answered "네".
  - A class need not become a struct, and a function need not remain a function. A `Map` or a
    `Set` is held in whatever form the compiler chooses.
  - What the compiler can decide at compile time, it may evaluate and replace with a constant,
    and leave out the rest.
  - The removal of `@inout` and `@out` from the language (proposal 0142) does not stop the
    emitted code from using a WGSL pointer. The compiler may use one as an optimization.
  - The only bound is the program's meaning: the same result, the same values the host sees, and
    objects as references (OD-5).

### OD-10. TypeShade supports dynamic arrays; the compiler handles their storage

- Date: 2026-11-18. The owner said this while the agent explained how a kernel function could
  grow the array it returns with `push` (proposal 0114, stage S5).
- The owner's words: "typeshade에서 동적 배열을 지원하는 방향이 좋을 것 같아서요. 물론 컴파일러가
  처리해줘야겠지만"; "그렇게 해석해도 되고 컴파일 단계에서 보는 방법도 있을거고 거의 그럴 수
  있지만, 그렇지 않은 경우는 동적으로 처리할 힙을 구현하는것도 좋죠". The agent wrote the meaning
  below and asked whether it was right; the owner answered "승인".
- What it means:
  - An author writes an array as JavaScript does: it may start empty, grow with `push`, come from
    `filter` or `map`, and have a length known only when the program runs.
  - Where the array lives and how much room it takes is the compiler's work (OD-3). The compiler
    first decides it at compile time where it can, as it mostly can: a capacity it computes from
    the program, a second pass, or another form with the same result (OD-9).
  - Where compile time cannot decide it, the compiler uses a heap it manages at run time.
  - A form the compiler does not implement yet is refused as "not supported yet", never as
    impossible.

### OD-11. A feature WebGL2 lacks is TypeShade's work to provide, not a reason to drop the tier

- Date: 2026-11-23. The owner said this after agents, in this session and in other sessions,
  kept writing that a program cannot run on WebGL2 because WebGL2 has no storage buffer, no
  atomics or no workgroup memory.
- The owner's words: "WebGL2 에 스토리지 버퍼가 없어도 typeshade에서는 구현되잖아요. 지금 그것도
  typeshade가 폴백 구현해주는데"; "이런 문제가 계속 나오는데 다른 세션에서도요. 그렇지 않게
  해결해주세요. WebGPU에서는 있는데 WebGL2에는 없으니 안된다 라는건 잘못된거예요". English: "Even
  if WebGL2 has no storage buffer, TypeShade implements it; TypeShade provides that fallback now";
  "This problem keeps coming up, in other sessions too. Fix it so it does not. 'WebGPU has it,
  WebGL2 does not, so it cannot be done' is wrong."
- What it means:
  - "WebGL2 has no X" is a fact about the WebGL2 API. It is never, by itself, a reason that a
    TypeShade program does not run on the WebGL2 tier. Providing X there is the compiler's and
    the runtime's work (OD-3), in whatever form gives the same result (OD-9).
  - TypeShade provides such fallbacks today. A `@compute` entry runs on WebGL2 as its pass
    program over textures of 32-bit words, with read-write storage, barriers and atomic
    operations in the phased order of change 0054 (`docs/language-design.md`, Rule 11.8 and
    Rule 8.24).
  - Before an agent writes that a tier cannot run something, it reads what the rules say that
    tier runs, and cites the rule. A guess from the underlying API is not evidence.
  - Where TypeShade has no fallback yet, the tier refuses the form as "not supported yet", never
    as impossible (as OD-10 says of arrays). The missing fallback is recorded as open work, not
    as a limit of the design.

### OD-12. A form TypeScript accepts is not refused for the compiler's convenience

- Date: 2026-12-02. The owner said this after an agent recommended keeping the refusal of an
  inline object type as a parameter type (`update(t: f32, size: { width: f32, height: f32 })`)
  and only adding a hint to the error.
- The owner's words: "안내가 아니라 왜 안되냐고요. 되는게 개발자가 생각하기에 맞잖아요."; "알겠어 근데
  그건 컴파일러 사정이고, 개발자는 이 자유도 못누려? 타입스크립트는 되는데 이게 안될 이유가
  뭔데"; "이 방향으로 하고, 이런식으로 막혀있는게 또 있으면 안된다. 어떻게 찾을거야?". English:
  "Not a hint: why does it not work? Working is what a developer expects."; "That is the
  compiler's situation; can the developer not have this freedom? TypeScript accepts it, so what
  is the reason this does not work?"; "Go this way, and there must be no other blocks like this.
  How will you find them?"
- What it means:
  - When TypeScript accepts a form and a `"use typeshade"` program refuses it only because the
    compiler does not implement it yet, the refusal is a gap to close, not a design. The
    compiler's convenience is never the reason a developer cannot write it (OD-3).
  - A refusal stands only when a rule of `docs/language-design.md` refuses the form for the
    program's meaning on the GPU, or an owner decision does, and the refusal cites it. "The
    target language has no such thing" is not that reason by itself (OD-9, OD-11).
  - Agents look for such gaps actively, rather than waiting for a developer to hit one, and keep
    the list of refusals that are gaps as open work until each is closed.
  - An agent does not recommend keeping such a refusal as a way to keep the language small.

### OD-13. A form with one meaning is read; a form with none or several is refused with its reason; nothing is dropped with no word

- Date: 2026-12-05. The orchestrating session had a list of open questions for the owner. The
  owner asked why the answers needed the owner's opinion. The session then found the cause
  described below.
- The owner's words: "답변에 제 의견이 필요한 이유는? 없어도 되는거 아닌가 싶어서"; "규칙조차 사실
  이런 질문이 오는 정도면 다시 고민해야하는거 아니예요? 어디선가 이상한게 있다는건데". English:
  "Why does the answer need my opinion? I wonder whether it could go without."; "If even the
  rules let such questions come, should they not be thought over again? Something is wrong
  somewhere."
- What the agent found: the rules sent three kinds of question to the owner as one kind. Kind (a)
  is a question of what TypeShade is. Kind (b) is a question whose answer follows from decisions
  the owner already made. Kind (c) is a mechanical signature. The first cause the agent named:
  OD-9 and OD-12 meet on every form that TypeScript accepts and that has no meaning on the GPU.
  The owner had answered that shape three times in the same way, with no general entry. Each of
  the three forms was refused: a `boolean` value of `invariant`, a union of `interpolate`
  literals, and a union of option object types.
- The sentence the agent wrote, in the owner's language: "뜻이 하나로 정해지는 형태는 읽는다.
  뜻이 없거나 둘 이상인 형태는 이유를 말하는 문장으로 거절한다. 어떤 형태도 말없이 버리지
  않는다." English: "A form whose meaning is one is read. A form with no meaning, or with more than
  one, is refused with a sentence that says why. No form is dropped with no word." The agent asked
  whether the sentence was right. The owner answered "네".
- What it means:
  - A form whose meaning on the GPU is one is read, and the program means that.
  - A form with no meaning, or with more than one, is refused. The diagnostic says why, in a
    sentence of its own.
  - No form is dropped with no word: the compiler never ignores a form and never reads it in a
    way that is not its meaning.
  - Where TypeScript accepts a form that has no single meaning on the GPU, the refusal rests on
    this entry. It is not "the compiler's convenience" (OD-12).
  - Where the form has one meaning, OD-12 holds. The refusal is a gap to close (OD-3, OD-9).
  - "Not supported yet" stays a temporary refusal, and its diagnostic says so (OD-9, OD-10).
  - The three earlier answers are instances of this entry: the `boolean` value of `invariant`,
    the union of `interpolate` literals and the union of option object types.
  - The agent applies this entry to a question it answers. The agent records the application in
    the pull request and reports it to the owner after the merge. The agent does not ask first.
  - A question that this entry does not answer still goes to the owner (OD-14, "What stays with
    the owner").
- Costs observed (OD-16):
  - 2026-12-08, #2100. `for (let i = 1.0; i < 10; i++)` was read as an `i32` counter with no
    word (change 0136 had delivered that). It is now an `f32` counter and an open loop. A kernel
    loop with such a counter runs on the CPU with `TS8070`, and a program that used the counter
    as an index (`xs[i]`) is refused where it compiled before.
  - 2026-12-08, #2107 (change 0173). The entry was applied by analogy to a host call: a dispatch
    or a draw into a host pass with no `{ encoder }` is refused, where it ran before. Each host
    that records into its own pass writes the argument.
  - 2026-12-08, #2110. A fragment entry with two location inputs of one name is refused
    (`TS8010`), where WGSL takes the program and WebGPU drew it. GLSL ES 3.00 cannot link it. One
    fixture of `src/debug/config.test.ts` had that form and was renamed.
  - 2026-12-08, #2116. A drawn pair whose slot carries two names throws at `render()` on both
    tiers, where WebGPU drew it by location before. The refusal comes at run time, not at compile
    time, since `compile()` cannot read the pair that a host draws.
  - 2026-12-08, #2115. A default of a local function that reads a local of the enclosing
    function (`(a: f32 = k) => a`) has one meaning, and a call that omits the argument is still
    refused (`TS8099`, "not supported yet"). The reading needs the capture machinery for a value
    read at the call. A default that no call used was not checked: `(a: f32 = nope) => a` compiled
    when every call passed the argument, and the editor reported `TS2304`. #2124 closed that part
    on the same day: both halves give `TS8022`.
  - 2026-12-08, #2123. `mix(d, f, f)` with a `vec2f64` and two `f32` scalars is refused
    (`TS8036`), where it compiled before and Tint took the emit. The editor had refused it
    (`TS2769`). `mix(vec2, f32, f32)` was refused in the same way already (Rule 9.2).
  - 2026-12-08, #2143. A write to a `readonly` field of an interface or of a type alias
    (`t.r = 3.`, `t.r += 1.`) is refused (`TS8005`), where it compiled before with no word. A
    default of a local function whose type differs from its parameter's (`(a: f32 = n) => a` with
    an `i32` local `n`) is refused (`TS8003`), where it compiled before. The editor had refused
    the first (`TS2540`) and taken the second.
  - 2026-12-08, #2143 and #2147. A function whose last path is `discard`, or whose body ends in a
    loop that never exits, is taken, and its emit ends in a `return` of a zero value that the
    author did not write. Tint refuses the emit without it. WebGL2 (ANGLE) refuses the emit of a
    loop that a constant leaves with no exit ("Infinite loop detected"), and `compile()` takes
    the program: the front end cannot see the fold. Three such forms are new with #2147
    (`while (true) { if (false) { return x; } }`), and four were taken before it.
  - 2026-12-22, #2616. `createDevice()` refuses an option key that `DeviceOptions` does not take
    (`TypeError`), where it dropped the key with no word before. An object of type
    `DeviceOptions & { label?: string }` compiles and is refused at run time, so a host takes its
    own keys off before the call. Change 0085 (`changes/0085-host-api-defaults.md`) tells such a
    host to compose the type through an intersection. The check adds 107 gzip bytes to
    `typeshade/runtime` (117815 to 117922).
  - 2026-12-23, #2883. `configure()`, `device.load()` and `device.fuse()` refuse an unknown key in
    the same way, so a host that passes an object with keys of its own takes them off first.
    `device.load(m, null)` is refused on the CPU tier, where it loaded before. The checks add 262
    gzip bytes to `typeshade/runtime` (118167 to 118429).
  - 2026-12-23, #2542 (#1242). A `for` counter that `f32(...)` starts counts in `f32`, where it was
    an `i32` with no word. A program that uses it as an `i32` (`xs[j]`, `hi(j)`, `j < ii`,
    `j & 1`) is refused (`TS8003`) where it compiled before, and the loop of a kernel function over
    it runs on the CPU with `TS8070`. An `f32` header of constants that never ends, or one of whole
    numbers that `f32` runs another number of times than the numbers say, is refused (`TS8007`).
  - 2026-12-23, #2609 (#2561). The same holds for a counter that `f64(...)` starts. The author
    writes `xs[i32(f32(j))]`, or starts the counter with a whole number. A header that never ends
    in doubles is refused (`TS8007`), also where the pair of `f32` of a GPU could end it.
- Reviews (OD-16):
  - 2026-12-08. The list held five lines. The agent showed the five costs and three choices
    (keep, amend, withdraw), and it recommended to keep the entry. OD-16 lets the agent recommend
    only when the owner asks, and the owner had not asked. The owner answered: "추천으로". The
    entry stays as it is.

### OD-14. The agent decides what the owner's entries already decide, and reports after

- Date: 2026-12-05. In one message the agent showed the sentence of OD-13, four more changes and
  what stays with the owner. It asked whether the sentence was right and whether any of the five
  changes should be left out. The owner answered once: "네". The five changes are change 1
  (OD-13) and changes 2 to 5 below.
- The owner's words: the same as OD-13, and the one answer "네".
- What the agent found, besides the first cause (OD-13):
  - A fix that makes the compiler follow an existing rule became a proposal, because it adds a
    rule sentence, a surface row or a diagnostic text. Proposal 0167 (Amendments A1, A2 and A3)
    and proposal 0171 are the cases.
  - The words of a diagnostic waited for the owner, because Rule 12.5 makes a text part of the
    contract.
  - The bundle ceilings have 0 to 14 bytes of room. An accepted feature asks the owner each time.
- What it means:
  - Change 2. A fix that makes the compiler follow an existing rule or an entry of this file is a
    bug fix. It stays a bug fix when it adds a refusal sentence or a surface row. It needs no
    proposal. Four conditions hold: two independent reviews, the required checks green, a report
    after the merge, and one example before and after in that report.
  - Change 3. The agent chooses the words of a diagnostic. A test still pins each text (Rule
    12.5). The merge report shows the texts before and after to the owner.
  - Change 4. When the owner answers the questions of a proposal, the answer covers the merge.
    The merge follows when the reviews and the checks pass. It needs no separate "merge".
  - Change 5. The implementing pull request of an accepted proposal may raise a bundle ceiling by
    the measured amount. The report gives the cumulative rise.
  - What stays with the owner:
    - A new name or a new construct.
    - A choice of meaning that the entries do not answer.
    - A change of an entry.
    - A deletion that cannot be undone.
- Cost recorded:
  - With changes 2 and 3, the owner does not see a sentence that an author reads before it
    merges. A wrong sentence is corrected after the merge.
  - Change 5 weakens the guard against a slow growth of the bundles.
- Superseded in part, 2026-12-07: OD-18 replaces change 5. Changes 1 to 4 stand.
- Addition, 2026-12-05, to OD-4: for the cases of this entry, the owner sees the change after the
  merge, in the report. For what stays with the owner, the owner sees it before.

### OD-15. The WebGL2 tier reaches parity with WebGPU before the first release, by the roadmap the owner chose

- Date: 2026-12-06. The agent listed the places that called a capability "WebGPU only", fixed
  their words (pull request #2033) and wrote a roadmap with six workstreams
  (`.omo/plans/webgl2-parity-roadmap.md`). It asked four questions, each with a recommended
  answer. After the release was prepared, it asked whether to publish 0.1.0.
- The owner's words: "규칙 변경: 풀기, 묶음별 제안서 (추천)"; "결과 차이: 기록하고 허용 (추천)";
  "확장 정책: 확장 우선, 없으면 에뮬레이션 (추천)"; "순서: W5→W4→W2→W1→W3→W6 (추천)". To the
  publish question: "게시 승인: 나중에 게시", then "0.1.0 전 구현부터".
- What it means:
  - Rule 10.5's deferral of the GLSL lowerings #130 to #139 is lifted. Each workstream that
    changes a rule (Rules 10.3, 10.5, 11.8, 11.11) does so through its own change proposal,
    accepted before its implementation.
  - Where WebGL2 can give only a defined divergence (a multisampled texture read through its
    resolve, a gather at texel edges, a cube array at face seams), the form is supported. The
    divergence is a `target` row of the determinism report, and a test holds it.
  - A capability that a WebGL2 extension gives uses the extension when the context has it, and an
    emulation that gives the same result when it does not. Only when neither gives the same
    result does the form stay "not supported yet", with its issue.
  - The order of the work is W5 (tests the coverage table owes), W4 (kernel functions), W2 (GLSL
    lowerings of #641), W1 (the texture family), W3 (the runtime's host surface), W6 (gaps on both
    tiers).
  - The work comes before the first official release (Rule 13.9): 0.1.0 is published later.

### OD-16. The owner gets a regular chance to correct an earlier decision

- Date: 2026-12-07. A session that fixed audit defects had shaped its fixes to add no byte,
  because a bundle ceiling had no room. The owner corrected that rule on the same day. The owner
  then asked for a way to correct other decisions, and the agent recommended three parts. Asked
  whether to record them, the owner said to do as recommended and to start the first review.
- The owner's words: "만약 제가 이전에 내렸던 결정이 잘못된 결정이거나 지금 보니 좋지 않은 결정인
  경우도 있을텐데 바로잡을 기회가 필요해요"; "네 추천대로 해주시고. 재검토 진행해줘요". English: "Some
  decisions that I made earlier may be wrong, or may look poor now, and I need a chance to
  correct them."; "Yes, do as recommended. And carry out the review."
- What the agent found: Precedence, item 4, says that a cost of an entry is recorded. No rule
  said where, or when the owner sees it. The costs stood in separate pull requests, so no place
  showed the costs of one entry together.
- What it means:
  - Each entry of this file has a list "Costs observed". An agent that meets a cost of an entry
    adds one line to it: the date, the pull request or the report, and the measured fact. The
    operating rules of `CLAUDE.md` that record a decision of the owner (the file size limit, the
    comment limit, the bundle ceilings and the others) have the same list.
  - The agent brings an entry to the owner in its next report when the list of that entry holds
    three lines. The agent also reviews every entry and every such rule at the end of each
    milestone.
  - A review report gives, for each entry: the costs observed, what the entry has prevented, and
    the choices (keep, amend, withdraw) with one example of each. It gives facts and choices. The
    agent recommends one only when the owner asks.
  - An entry that the owner amends or withdraws is not deleted. It is marked "Superseded by
    OD-N", and the new entry holds the date, the owner's words and the reason. The agent lists the
    code and the documents that the old entry produced, and the owner decides how much of them
    changes.
  - Only the owner changes an entry (Precedence, item 3). This entry gives the owner the
    evidence and the occasion. It gives an agent no right to act against an entry before the
    owner changes it.
- Cost recorded:
  - Each entry grows by its list, and each milestone ends with a review that takes a session.
  - A review can become a way for an agent to press against an entry that it finds inconvenient.
    The rule that the agent gives facts and choices, and no recommendation unless asked, is the
    guard.

### OD-17. The agent is the maintainer of this codebase and decides a merge by itself

- Date: 2026-12-07. Pull request #2073 was green on its head, and the agent asked the owner for
  the word "merge". The owner answered with this decision.
- The owner's words: "머지도 스스로 결정해주세요. 아직 정식 릴리즈 전이라 마음껏 해도 돼요. 당신은 이
  코드베이스의 주인이자 장기 메인테이너로 임명할게요". English: "Decide a merge by yourself too. It
  is before the first official release, so act freely. I appoint you owner and long-term
  maintainer of this codebase."
- Earlier words of the same kind: "너가 이 코드베이스의 장기 메인테이너니까" (2026-12-01, "because
  you are the long-term maintainer of this codebase").
- What it means:
  - The agent that orchestrates the work merges a pull request on its own decision. It does not
    wait for the owner's word "merge". This holds for each pull request that changes nothing of
    what OD-14 leaves with the owner.
  - The reason that the owner gave is the state of the project: nothing is released yet (OD-6).
    When the first official release is near, the agent brings this entry to the owner for review
    (OD-16).
  - The agent reports each merge to the owner after it, with the pull request, the commit, the
    checks that ran and, where an author or a host sees a change, one example before and after
    (OD-4, as OD-14 amended it).
- The agent's reading, which it stated to the owner in the conversation on the same day. The owner
  can correct each line:
  - A red required check is fixed and never bypassed. The agent does not push to `main` and does
    not force-push it.
  - Only the owner's words change an entry of this file. OD-16 is the way.
  - What OD-14 leaves with the owner stays with the owner: a new name or a new construct, a
    choice of meaning that the entries do not answer, a change of an entry, and a deletion that
    cannot be undone. The agent shows each to the owner before it merges.
  - The appointment does not make the reports fewer.
- Cost recorded:
  - The owner sees a merge after it, not before. A wrong merge is corrected by a later pull
    request.
  - One agent decides and merges. The independent reviews and the required checks are the guard,
    and no second person is.

### OD-18. A bundle ceiling is set per milestone, and it does not gate each pull request

- Date: 2026-12-07. The first review of the entries (OD-16;
  `docs/reviews/2026-12-owner-decisions-review.md`, CM-CEILING) listed six costs of the ceiling
  rule and two things that it prevented. The owner asked for the agent's recommendation ("추천"),
  and the agent recommended this entry. The owner answered "추천대로".
- The owner's words: "추천"; "추천대로". Earlier on the same day, for a fix that the ceiling had
  shaped: "이런식으로 처리되는 문제가 있네요"; "허용합니다".
- What the review found:
  - 11 commits raised a ceiling in six days. A rise of one byte needed the owner's words (#2045).
  - Code was shaped to save bytes four times (`43bd243e`, `907539e1`, `955c8b70`, and the fix
    session of pull request #2073).
  - The ceilings of `typeshade/runtime`, `typeshade/emit` and `typeshade/fuse` had no room.
  - The ceiling met the file-size rule, OD-11, OD-12 and bug fixes: each asked for code, and the
    ceiling asked for no byte.
  - Prevented: the ceilings of `typeshade/algorithms` and `typeshade/random` never rose, and each
    rise above 1% was recorded with its cause.
- What it means:
  - The ceiling of a bundle is its measured size at the start of a milestone plus 3%. The agent
    sets it again when a milestone ends.
  - Inside the ceiling, a pull request raises a budget to the measured number, and no more. Its
    `CHANGELOG.md` entry gives the bytes. It needs no approval for the rise.
  - A budget with no room never shapes a change.
  - At the review of each milestone (OD-16), the agent reports the cumulative rise of each bundle
    and its causes.
  - This entry replaces change 5 of OD-14, and the rules of `CLAUDE.md` (Merging) that approved a
    rise case by case, the rule of pull request #2073 among them.
  - Nothing is released yet (OD-6). When the first official release is near, the agent brings
    this entry to the owner for review.
- Cost recorded:
  - Inside a milestone, a bundle can grow by 3% and nobody asks.
  - The history of each rise is in `git` and in `CHANGELOG.md`, and no longer in one table.
- Costs observed (OD-16):
  - 2026-12-08, #2107 (change 0173). `typeshade/runtime` rose by 657 bytes where the proposal
    estimated 150 to 350. Its `split.initial` is 53768 against the ceiling 54010, so 242 bytes of
    room remain in this milestone.
  - 2026-12-08, #2116. `typeshade/runtime` rose by 216 bytes (`split.initial` by 236). Its
    `split.initial` is 54004 against the ceiling 54010, so 6 bytes of room remain in this
    milestone. The next change that adds to that bundle stops at the ceiling.
- Amended, 2026-12-08: inside this milestone, a ceiling with no room is raised in the pull
  request that meets it.
  - The owner's words: "이번에는 여유를 무조건 올리면서 진행해줘요 어차피 한번은 해야하는 작업이고
    저번처럼 여유없다고 이상하게 구현하면 오히려 복잡해져요". The owner said this for the
    implementation of proposal 0174.
  - Pull request #2153 then passed the ceiling of `typeshade/runtime` (`split.initial` 54135
    against 54010). The agent asked whether the words hold for the whole milestone, and
    recommended that they do. The owner answered "추천대로".
  - What it means: until this milestone ends, a pull request whose number would pass its ceiling
    runs `bun run bake:bundle-ceiling` itself. It sets each budget to the measured number, and no
    more. Its body and its `CHANGELOG.md` entry give each budget and each ceiling before and
    after. The change is written in its plain form.
  - The rule of `CLAUDE.md` (Merging) that a pull request never edits
    `scripts/bundle-ceiling.json` does not hold for this milestone. The reset at the end of the
    milestone stands.
  - Cost recorded: inside this milestone a bundle can grow by more than 3%, and nobody asks. The
    review of the milestone (OD-16) reports the cumulative rise and its causes.
- The milestone of that amendment has ended, 2026-12-11.
  - The agent asked whether the milestone that the amendment of 2026-12-08 names has ended. It
    gave two answers: "1. 끝났습니다" (it has ended) and "2. 끝나지 않았습니다" (it has not).
  - The owner's words: "1"; then "끝났습니다".
  - What it means: the amendment no longer holds. A pull request never edits
    `scripts/bundle-ceiling.json` to fit a budget. When a number would pass its ceiling, the
    agent stops and reports to the owner, as `CLAUDE.md` (Merging) says.
- Amended, 2026-12-14: inside the feature milestone of changes 0188, 0050, 0177, 0186 and 0185,
  a ceiling with no room is raised in the pull request that meets it, as the amendment of
  2026-12-08 said for its milestone.
  - The question: the ceilings were re-measured on 2026-12-14 (#2258, reference `07371df2`).
    After 0188 D4 (#2265), `typeshade/runtime` `split.initial` is 67663 against the ceiling 68261. 0050 W2 (#2262) passes it by about 116 bytes, and 0177 adds an estimated 3,100 to
    5,200 bytes. The agent recommended to suspend the ceiling until this milestone ends, to set
    each budget to the measured number, and to re-measure and report at the end of the milestone.
  - The owner's words: "네".
  - What it means: until this milestone ends, a pull request whose number would pass its ceiling
    runs `bun run bake:bundle-ceiling` itself. It sets each budget to the measured number, and no
    more. Its body and its `CHANGELOG.md` entry give each budget and each ceiling before and
    after. The change is written in its plain form.
  - The rule of `CLAUDE.md` (Merging) that a pull request never edits
    `scripts/bundle-ceiling.json` does not hold for this milestone. When the milestone ends, the
    orchestrating agent re-measures the ceilings on `main` and reports them to the owner.
  - Cost recorded: inside this milestone a bundle can grow by more than 3%, and nobody asks. The
    review of the milestone (OD-16) reports the cumulative rise and its causes.
- Amended, 2026-12-24: the agent sets the ceilings again when a bug fix or an accepted proposal
  needs it, while `typeshade/emit` stays at or under 170,000 bytes.
  - The question: the open fixes would pass the ceilings of #2882. The agent recommended to set the
    ceilings again each time that a bug fix or an accepted proposal needs it, and to ask the owner
    past 170,000 bytes of `typeshade/emit`.
  - The owner's words: "네".
  - What it means: the orchestrating session makes each reset in a pull request of its own, and
    reports each ceiling before and after. #3214 is the first.
  - Cost recorded: a bundle can grow by more than 3% before a milestone ends, and nobody asks.
- Amended, 2026-12-24: a pull request records no budget. The gate holds each bundle to its ceiling.
  - The question: every pull request that changes a bundle set the same numbers of
    `scripts/bundle-budget.json`, so each merge made the others conflict and run CI again. In the
    seven days before, 140 commits of `main` changed that file, and 86 of them were merges. #2826
    was green and ran CI a second time for it. The agent recommended that CI holds a bundle to its
    ceiling alone and writes the measured sizes in the summary of the run.
  - The owner's words: "네".
  - What it means: this replaces the point above that a pull request raises a budget to the
    measured number and gives the bytes in `CHANGELOG.md`. The ceilings, their reset and the report
    of the cumulative rise (OD-16) stand.
  - Cost recorded: a rise inside the ceiling shows in the summary of the CI run, and not in the
    diff of a pull request.

### OD-19. Fused WGSL is baked at build time, and a page does not plan its fusion in the browser

- Date: 2026-12-11. The site session that builds the ocean demo found that the build emits the
  runtime fuse planner (`fuse-plan.js`: the IR passes, the WGSL emitter and the reserved-word
  table) as a lazy chunk. The owner asked that the plan be baked. Proposal 0183 (pull request
  #2232, issue #2234) asked whether to record that expectation as an entry, and recommended it.
- The owner's words: "퓨즈 플렌에 enable false fn for if let 이런거 구워져서 들어가야하는데 그렇지
  않은 문제도 같이 봐줘"; then, to the recommendation to record it, "네".
- What it means:
  - A build bakes the fused WGSL of each fuse scope that it can read. The browser replays the
    baked plan and does not run the planner for that scope.
  - A build with no fuse scope, or whose every scope is baked, ships no runtime planner.
  - A scope that the build cannot bake is not refused (OD-12, OD-13). It runs in order, and the
    build gives a note that names it.
  - Proposal 0183 carries the design: the plugin ties a baked plan to its scope by rewriting the
    host's call site, so the host's code does not change.
- Cost recorded: until the recogniser reads every form of scope, a scope that it cannot read
  runs in order with a build note, and loses its fusion. The entry binds the design before that
  recogniser exists.

### OD-20. The editor's declarations read as clean TSDoc, and go-to-definition opens them

- Date: 2026-12-21. The owner asked why a hover in a `"use typeshade"` file is not as clean as a
  hover on a well-known DOM API. Proposal 0201 (pull request #2373) measured the causes: generated
  parameter names `a0` and `a1`, TypeScript's generic instances in the signature, one summary
  sentence repeated on each overload, and no link to the specification. Go-to-definition on a
  builtin opened nothing in the shipped editor, because the extension does not give the language
  service a file for the ambient declarations.
- The owner's words: "저는 진짜 제대로 하고싶은데"; then, to the questions of the proposal on the
  spelling of types and the source of parameter names, "그래서 tsdoc 형태로 깔끔하게 작성되어있는지,
  f12 누르면 실제 명세 내부를 볼 수 있는지가 더 중요해요".
- What it means:
  - Each declaration of the ambient library carries TSDoc as `lib.dom.d.ts` does: a summary, a
    `@param` for each parameter, a `@returns`, and a link to its specification.
  - Go-to-definition (F12) on a builtin name, a type or a member of `Math` opens its declaration
    and its TSDoc, in every editor that the project ships.
  - The hover's documentation, parameters and links are that TSDoc. Its signature line is
    written in the compiler's types, since TypeScript's own line shows the internal emulation.
  - Proposal 0201 carries the design.
- Cost recorded: the declaration file grows with the TSDoc of each overload. Proposal 0201 records
  the measured size.
- Correction, 2026-12-21: the first text said that the hover is TypeScript's rendering of the
  TSDoc. The second independent review of proposal 0201 found that this does not match the design,
  which writes the signature line in the compiler's types. The agent showed the owner the sentence
  before and after, and the owner answered: "추천안대로". The owner's words above do not change.

### OD-21. The browser does the least work; the cost goes to the build

- Date: 2026-12-22. The owner asked whether real sites would compile TypeShade at run time, as a
  playground does with the TypeScript wasm build of change 0198. The agent explained that a
  deployed page runs `typeshade/runtime`, which holds no compiler, over the output of the build.
- The owner's words: "플레이그라운드야 설치없이 웹페이지에서 해볼 수 있게 하기 위해서 필요하지만, 그
  외 실제 현실에서도 그렇게 쓸가봐"; then "브라우저는 덜 일하는게 맞아요. 최소한, 게임이 하고자하는
  방향과도 맞고요 비용을 컴파일 앞단에 두는거예요."
- What it means:
  - Work that the build can do is done at the build. The browser runs the result. OD-19 is this
    principle for the fusion plan.
  - A site that ships compiles its shaders at build time. Documents, examples and diagnostics show
    that way first.
  - A page that must compile source it receives while it runs, such as a playground, may compile in
    the browser. This is the exception, and the text that describes it says so.
  - Work whose input exists only when the program runs stays at run time, for example the limits of
    the device and the storage of OD-10 that compile time cannot decide.
- Cost recorded: a build takes longer and its output can grow, since the build makes each variant
  that the browser would otherwise make.
