import type { ConsoleLog } from './console.js';
import type { CheckTable } from './check-sites.js';
import type { FragmentBinding } from './host-entry.js';
import type { GlText } from './gl-source.js';

export interface FragmentEntry {
  readonly name: string;
  readonly fn: string;
  readonly entryPoint?: string;
  readonly wgsl: string;
  readonly wgslInteger?: string;
  readonly params: readonly string[];
  readonly out: string | null;
  readonly bindings: readonly FragmentBinding[];
  readonly gl?: {
    readonly frag: GlText;
    readonly blocks: Readonly<Record<string, string>>;
    readonly samplers: Readonly<Record<string, string | null>>;
  };
  readonly noGl?: string;
  readonly noCpu?: string;
  readonly console?: true;
  readonly errors?: CheckTable;
  readonly log?: ConsoleLog;
}
