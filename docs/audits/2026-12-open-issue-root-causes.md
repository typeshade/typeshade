# Audit of the open issues by root cause

- Date: 2026-12-28.
- Audited commit: `7244106d` (`origin/main`).
- Scope: the 455 issues that were open on that day, and the parts of `src/` that they lead to.
- Status: complete for one pass. This file changes no code, no test, no rule and no entry.
- Asked by the owner on 2026-12-28: "컴파일러 구조가 잘못된건지 이슈가 엄청 많잖아요" (English: "Is
  the structure of the compiler wrong? There are so many issues").

## 1. Verdict

The shape of the compiler holds: one IR, three backends and a CPU oracle. Two facts have no
representation of their own in it, and the issues collect there.

1. **Which variable or type this is.** The compiler holds the answer as the text of a name.
2. **Which object this is, and when it is read.** Each feature decides again between a copy and an
   alias, and moves code ahead of a statement by its own rule.

Of the 455 issues, 179 give a wrong value or an output that a target refuses, with no diagnostic. The
roots `name`, `reference` and `order` hold 131 issues, and 96 of the 179.

The owner asked the same question on 2026-09-28, and #347 answered it: one meaning is written by hand
in several places. Its three work items are closed (#348, #349, #350). They gave the analyses one table
of what a function reads and writes. The table names what it holds by text
(`FnWrites` of `src/core/passes/effects.ts` is a map from a name to a set of names), so it inherits
the first gap and does not touch the second.

## 2. The count

| Root            | Meaning                                                                                  | Issues | Wrong with no diagnostic |
| --------------- | ---------------------------------------------------------------------------------------- | -----: | -----------------------: |
| `incomplete`    | A form with one meaning is refused or not supported                                      |     72 |                        8 |
| `reference`     | Which object a name or a place stands for: a copy against an alias, a write that is lost |     50 |                       40 |
| `number`        | The type or the value of a number                                                        |     46 |                       28 |
| `feature`       | A request, or a performance goal                                                         |     45 |                        0 |
| `name`          | Two things meet because their names are equal texts                                      |     44 |                       22 |
| `check-missing` | A target refuses what the front end takes                                                |     37 |                       26 |
| `order`         | When an operand runs, how often, and when a value is read                                |     37 |                       34 |
| `text`          | The words of a diagnostic or a document                                                  |     28 |                        0 |
| `other`         | None of these                                                                            |     23 |                       12 |
| `type-identity` | Part of a type is lost, or a type is computed twice with two answers                     |     22 |                        9 |
| `cycle`         | Recursion with no guard, or time that grows too fast                                     |     18 |                        0 |
| `tooling`       | CI, tests, release                                                                       |     17 |                        0 |
| `halves`        | The compiler and the editor answer differently                                           |     16 |                        0 |
|                 | Total                                                                                    |    455 |                      179 |

**How it was made.** Five agents read the issues, 91 each, with one written guide. An issue has one
root. The orchestrating agent compared a random sample of 24 with the title and the first lines of the
cause, and would move one of them (#2766, from `incomplete` to `other`). It put the issues of `name`
into the three kinds of section 3.1 from the title and the reason that the first reader wrote.

**Limits.**

- An agent read at most the first 3,000 characters of an issue.
- The count says how many issues are open. It does not say how often an author meets one. Many of
  them come from generated programs and from reviews, and combine three or more features.
- Some issues hold several defects (#321, #1794, #2358, #3237). Each counts once.
- That one repair closes every issue of a root is an inference. Section 4 says how to check it.

## 3. The two gaps in the code

### 3.1 A name is a text

**Fact.** The IR names a variable by a string: `varref`, `param` and `constref` of
`src/core/ir/nodes.ts` hold `name: string`, and a call holds `fn: string`. The scope of the lowering is a stack of
maps from a string to a binding (`src/compiler/ts/context.ts`). About 37 loops in `src/` look for a
free name, each with its own set of taken names.

The 44 issues of the root are of three kinds:

| Kind                                                                                     | Issues                                                                                                                                            | Count |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----: |
| A name that the compiler makes meets a name of the author, or another name that it makes | #2557, #2685, #2701, #2731, #2748, #2763, #2827, #2828, #2835, #2870, #2967, #2990, #3004, #3040, #3081, #3108, #3145, #3186, #3226, #3247, #3332 |    21 |
| A lookup by text finds the wrong declaration                                             | #2556, #2631, #2650, #2658, #2659, #2663, #2689, #2863, #2867, #2905, #3124, #3172, #3296, #3303, #3305, #3331                                    |    16 |
| Another use of a name as a key                                                           | #2729, #2737, #2805, #3020, #3146, #3167, #3185                                                                                                   |     7 |

Example (#3145). The value is 1, and TypeScript gives 5. With the parameter named `x` it is 5.

```ts
"use typeshade";
function l(callback_arg_1: f32): f32 { return callback_arg_1; }
function two(g: (y: f32, i: f32) => f32): f32 { return g(5., 1.); }
export function f(): f32 { return two(l); }
```

### 3.2 An object has no place, and an expression has no order

**Fact.** An expression of the IR is a tree with no order of its own. A lowering that must keep an
order moves statements ahead of the current one. 34 files of `src/compiler/ts/` take part in that. Each
feature also decides if it hands on a copy or a pointer.

**Inference.** `reference` (50 issues) and `order` (37) are two sides of one gap. In #3164
`r?.k[f()]` reads the list before `f` runs, because `?.` holds its receiver in a temporary copy. In
#2656 an assignment binds the indices of its target before the right side, and not the object. A
form of the IR that says "this place, evaluated at this point" would give both the same answer.

OD-5 makes this hard, and it is a cost of that entry: an object is passed as JavaScript passes it,
and WGSL and GLSL have no such reference.

## 4. Proposal

Nobody has decided this. Each step is a pull request of its own.

1. **Find the name defects by machine.** A metamorphic test takes the programs of the test suite,
   renames the variables of the author to the names that the compiler makes (`self_`, `init`, `_opt`,
   `callback_arg_1`), and compares the values. A name must not change a value. This finds the rest
   of the first kind, and it shows when the kind is gone.
2. **Give one owner to each generated name.** One module makes every such name, and it knows
   all the names of the program. A policy test refuses a second free-name loop. Candidates: the
   21 issues of the first kind.
3. **Resolve a name to its declaration.** The lowering keys a binding by the declaration that the
   binder of TypeScript gives, and not by its text. Candidates: the 16 issues of the second kind.
4. **Design the place and its order.** First a prototype on `?.`, `??` and the compound assignment,
   with the issues of those forms as its test. A proposal in `changes/` follows only if the
   prototype closes them. Candidates: 87 issues.

**How to check a step.** Before it starts, the example of each candidate issue goes into one test
file. The step reports how many of them it closes. If step 2 closes fewer than half of its
candidates, the inference of this audit is wrong, and step 3 waits for a new reading.

**Risk.** Step 2 changes generated names in the emitted text, so goldens change. Step 3 touches the
lowering of every form. Step 4 is the largest, and it can cost size and time in the browser (OD-18,
OD-21). Steps 1 to 3 can be undone one pull request at a time.

**What this does not fix.** `incomplete` (72) and `number` (46) are work on separate forms.
`feature` (45) is no defect.

## 5. The issues of each root

- `incomplete`: #130, #131, #132, #133, #134, #135, #136, #137, #180, #634, #639, #640, #641, #643, #809, #991, #1118, #1119, #1136, #1249, #1340, #1560, #1966, #1967, #1973, #2338, #2339, #2345, #2346, #2347, #2559, #2565, #2589, #2604, #2639, #2640, #2666, #2667, #2670, #2686, #2699, #2720, #2755, #2757, #2759, #2764, #2766, #2791, #2862, #2878, #2892, #2930, #2959, #2996, #3003, #3075, #3083, #3104, #3107, #3151, #3168, #3180, #3188, #3208, #3240, #3244, #3261, #3263, #3297, #3337, #3339, #3341
- `reference`: #2564, #2583, #2596, #2629, #2651, #2655, #2657, #2683, #2732, #2745, #2752, #2753, #2754, #2783, #2798, #2799, #2800, #2814, #2829, #2836, #2895, #2901, #2909, #2910, #2916, #2918, #2965, #2968, #2979, #2982, #2984, #2987, #2988, #2992, #3006, #3049, #3071, #3091, #3126, #3153, #3154, #3155, #3160, #3164, #3176, #3237, #3238, #3262, #3271, #3336
- `number`: #1205, #1237, #1255, #1262, #1275, #1328, #1332, #1380, #1483, #1497, #1514, #1965, #2206, #2320, #2570, #2602, #2634, #2648, #2674, #2704, #2712, #2713, #2726, #2760, #2762, #2768, #2784, #2787, #2808, #2810, #2812, #2813, #2832, #2840, #2875, #2880, #2889, #2976, #3050, #3113, #3134, #3136, #3175, #3227, #3228, #3229
- `feature`: #67, #153, #204, #459, #535, #536, #537, #539, #541, #542, #543, #557, #604, #632, #633, #635, #636, #637, #638, #642, #791, #841, #847, #850, #851, #969, #984, #986, #1018, #1116, #1196, #1253, #1263, #1550, #2032, #2234, #2309, #2552, #2675, #2676, #2723, #2877, #2945, #3114, #3280
- `name`: #2556, #2557, #2631, #2650, #2658, #2659, #2663, #2685, #2689, #2701, #2729, #2731, #2737, #2748, #2763, #2805, #2827, #2828, #2835, #2863, #2867, #2870, #2905, #2967, #2990, #3004, #3020, #3040, #3081, #3108, #3124, #3145, #3146, #3167, #3172, #3185, #3186, #3226, #3247, #3296, #3303, #3305, #3331, #3332
- `check-missing`: #160, #321, #1137, #1206, #1232, #1244, #2090, #2312, #2319, #2507, #2588, #2591, #2615, #2624, #2646, #2740, #2789, #2790, #2834, #2842, #2843, #2853, #2947, #2969, #2981, #3000, #3027, #3056, #3129, #3130, #3152, #3161, #3177, #3246, #3306, #3307, #3333
- `order`: #1268, #1271, #2630, #2632, #2656, #2733, #2772, #2773, #2785, #2796, #2797, #2855, #2866, #2906, #2917, #2928, #2971, #2972, #2973, #2995, #3008, #3048, #3052, #3055, #3058, #3063, #3064, #3065, #3078, #3115, #3144, #3165, #3166, #3181, #3184, #3241, #3251
- `text`: #455, #968, #1281, #1294, #1314, #1386, #1399, #1467, #2317, #2525, #2590, #2593, #2594, #2649, #2671, #2815, #2854, #2879, #2890, #3005, #3024, #3036, #3073, #3098, #3135, #3169, #3245, #3313
- `other`: #347, #684, #703, #1794, #2179, #2313, #2358, #2587, #2709, #2721, #2742, #2744, #2769, #2837, #2857, #2900, #2974, #2989, #3007, #3015, #3084, #3131, #3222
- `type-identity`: #1256, #1269, #2547, #2558, #2567, #2568, #2611, #2647, #2707, #2728, #2758, #2774, #2793, #2794, #2841, #2935, #3051, #3082, #3127, #3162, #3257, #3287
- `cycle`: #1220, #1860, #2622, #2672, #2795, #2838, #2856, #2893, #2919, #3023, #3033, #3092, #3137, #3138, #3189, #3230, #3256, #3316
- `tooling`: #644, #645, #2000, #2311, #2314, #2417, #2722, #2847, #2858, #2859, #2872, #3046, #3067, #3079, #3088, #3224, #3314
- `halves`: #181, #186, #2592, #2778, #2807, #2868, #2983, #2991, #3017, #3025, #3076, #3093, #3132, #3133, #3215, #3253
