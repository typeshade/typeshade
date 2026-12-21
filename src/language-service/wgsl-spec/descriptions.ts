import type { WgslSpecDescriptions } from './types.js';
import { WGSL_SPEC_COMMIT } from './anchors.js';
import { WGSL_SPEC_ARRAY } from './descriptions/array.js';
import { WGSL_SPEC_ATOMIC } from './descriptions/atomic.js';
import { WGSL_SPEC_BIT_REINTERP } from './descriptions/bit-reinterp.js';
import { WGSL_SPEC_CONSTRUCTOR } from './descriptions/constructor.js';
import { WGSL_SPEC_DERIVATIVE } from './descriptions/derivative.js';
import { WGSL_SPEC_LOGICAL } from './descriptions/logical.js';
import { WGSL_SPEC_NUMERIC } from './descriptions/numeric.js';
import { WGSL_SPEC_PACK } from './descriptions/pack.js';
import { WGSL_SPEC_QUAD } from './descriptions/quad.js';
import { WGSL_SPEC_SUBGROUP } from './descriptions/subgroup.js';
import { WGSL_SPEC_SYNC } from './descriptions/sync.js';
import { WGSL_SPEC_TEXTURE } from './descriptions/texture.js';
import { WGSL_SPEC_UNPACK } from './descriptions/unpack.js';

export const WGSL_SPEC_NOTICE = 'This file includes material copied from or derived from "WebGPU Shading Language", https://gpuweb.github.io/gpuweb/wgsl/ (commit 358eebc). Copyright © 2026 World Wide Web Consortium. https://www.w3.org/copyright/software-license-2023/\n\nThe specification\'s own notice: Copyright © 2026 World Wide Web Consortium. W3C® liability, trademark and permissive document license rules apply.\n\nW3C Software and Document License\n\nBy obtaining and/or copying this work, you (the licensee) agree that you have read, understood, and will comply with the following terms and conditions.\n\nPermission to copy, modify, and distribute this work, with or without modification, for any purpose and without fee or royalty is hereby granted, provided that you include the following on ALL copies of the work or portions thereof, including modifications:\n\nThe full text of this NOTICE in a location viewable to users of the redistributed or derivative work.\nAny pre-existing intellectual property disclaimers, notices, or terms and conditions. If none exist, the W3C software and document short notice should be included.\nNotice of any changes or modifications, through a copyright statement on the new code or document such as "This software or document includes material copied from or derived from [title and URI of the W3C document]. Copyright © [$year-of-document] World Wide Web Consortium. https://www.w3.org/copyright/software-license-2023/"\n\nTHIS WORK IS PROVIDED "AS IS," AND COPYRIGHT HOLDERS MAKE NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO, WARRANTIES OF MERCHANTABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE SOFTWARE OR DOCUMENT WILL NOT INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS.\n\nCOPYRIGHT HOLDERS WILL NOT BE LIABLE FOR ANY DIRECT, INDIRECT, SPECIAL OR CONSEQUENTIAL DAMAGES ARISING OUT OF ANY USE OF THE SOFTWARE OR DOCUMENT.\n\nThe name and trademarks of copyright holders may NOT be used in advertising or publicity pertaining to the work without specific, written prior permission. Title to copyright in this work will at all times remain with copyright holders.';

export const WGSL_SPEC_DESCRIPTIONS: WgslSpecDescriptions = {
  notice: WGSL_SPEC_NOTICE,
  commit: WGSL_SPEC_COMMIT,
  functions: {
    ...WGSL_SPEC_ARRAY,
    ...WGSL_SPEC_ATOMIC,
    ...WGSL_SPEC_BIT_REINTERP,
    ...WGSL_SPEC_CONSTRUCTOR,
    ...WGSL_SPEC_DERIVATIVE,
    ...WGSL_SPEC_LOGICAL,
    ...WGSL_SPEC_NUMERIC,
    ...WGSL_SPEC_PACK,
    ...WGSL_SPEC_QUAD,
    ...WGSL_SPEC_SUBGROUP,
    ...WGSL_SPEC_SYNC,
    ...WGSL_SPEC_TEXTURE,
    ...WGSL_SPEC_UNPACK,
  },
};
