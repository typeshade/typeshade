import { doc, util } from 'prettier';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import type { EstreeNode } from './estree.js';
import { createPlugin } from './plugin.js';

const plugin = createPlugin({
  typescript,
  estree: estree as unknown as Parameters<typeof createPlugin>[0]['estree'],
  builders: doc.builders,
  addTrailingComment: (node: EstreeNode, comment: EstreeNode) =>
    util.addTrailingComment(node, comment),
});

export const { languages, parsers, printers } = plugin;
export { createPlugin };
export default plugin;
