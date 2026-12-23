import { hostNameOf } from './host-spelling.js';

export const noHostValue = (
  tier: 'cpu' | 'debug',
  kind: 'global' | 'function',
  name: string,
): string => `typeshade/${tier}: host-provided ${kind} '${hostNameOf(name)}' has no CPU value`;
