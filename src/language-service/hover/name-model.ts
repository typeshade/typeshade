export interface HoverTag {
  readonly name: string;
  readonly parameter?: string;
  readonly text: string;
}

export interface HoverName {
  readonly signature: string;
  readonly facts: readonly string[];
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
}
