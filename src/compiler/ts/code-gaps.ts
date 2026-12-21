export interface CodeGap {
  readonly from: number;
  readonly to: number;
  readonly why: string;
}

export const CODE_GAPS: readonly CodeGap[] = [
  {
    from: 8011,
    to: 8012,
    why:
      'retired codes. TS8012 was HOST_API, a list of JavaScript globals refused by their spelling; ' +
      "a name nothing declares is UNKNOWN_NAME, UNKNOWN_FN or UNKNOWN_TYPE by its position, and one the file declares is the file's (Rule 2.1). A gap is never reused",
  },
  {
    from: 8039,
    to: 8040,
    why:
      'unspent block of #162: while several sessions worked the issue list in parallel, each drew from a block of codes ' +
      'so that two branches in flight could not claim one number twice; F64_ENTRY_IO (TS8038) is the last code of the sequential range, ' +
      "and a block's unused codes (TS8039 to TS8067) stay unspent",
  },
  {
    from: 8042,
    to: 8049,
    why: 'unspent block of #162 (TS8039 to TS8067); TEXTURE_ARGUMENT (TS8041) and RESERVED_NAME (TS8068) were assigned from blocks',
  },
  {
    from: 8053,
    to: 8053,
    why:
      'retired by change 0134 (INT_LITERAL_DEPRECATION): the warning of the window of #148, an undecided integer-written declaration ' +
      '"types as f32 today; it will type as i32". Change 0134 infers a number\'s type from its uses and keeps no default for an author to learn, so the warning has no true text',
  },
  {
    from: 8054,
    to: 8067,
    why: "unspent block of #162 (TS8039 to TS8067); a block's unused codes stay unspent",
  },
  {
    from: 8076,
    to: 8076,
    why:
      'reserved by draft proposal 0052 (not on main), changes/0067-kernel-workgroup-size.md (decision D7) and ' +
      'changes/0107-numerical-contract.md; it stays unused while that draft is open',
  },
  {
    from: 8078,
    to: 8078,
    why: 'retired by change 0131 (numerics): TS8078 was the refused numerical contract of change 0107; change 0131 removed the construct and retired the code',
  },
  {
    from: 8080,
    to: 8080,
    why:
      'retired by change 0142 (VALUE_ARRAY_WRITE_LOST): TS8080 was the refused write to an array parameter that no `return` carries back ' +
      "(change 0138, Amendment A15); change 0142 makes an array parameter the caller's object, so such a write is the program's meaning and no refusal has a true text",
  },
  {
    from: 8081,
    to: 8081,
    why:
      'reserved by change 0198 (TypeScript 7, the wasm init sentences), whose implementation is not on main; ' +
      'the change that declares TS8081 removes this entry',
  },
];
