/** A span of UTF-16 code units in one text. */
export interface TextSpan {
  /** UTF-16 offset where the span begins. */
  readonly start: number;
  /** Length of the span, in UTF-16 code units. */
  readonly length: number;
}
