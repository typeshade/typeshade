import { didYouMean, similarName } from '../unknown-names.js';

export const SLOT_PARTS = ['group', 'binding'] as const;
export type SlotPart = (typeof SLOT_PARTS)[number];

export interface OptionMistake {
  readonly meant: SlotPart | undefined;
  readonly sentence: (kind: string, binding: string) => string;
}

export function optionMistake(
  key: string,
  before: readonly (string | undefined)[],
  written: readonly (string | undefined)[],
): OptionMistake | undefined {
  const known = SLOT_PARTS.find((part) => part === key);
  if (known !== undefined) {
    if (!before.includes(key)) return undefined;
    return {
      meant: undefined,
      sentence: (_, binding) => `"${binding}" gives ${key} twice, and one option has one value.`,
    };
  }
  const similar = similarName(key, [SLOT_PARTS]);
  const meant = SLOT_PARTS.find((part) => part === similar && !written.includes(part));
  const remedy = meant === undefined ? `Remove "${key}".` : didYouMean(meant);
  return {
    meant,
    sentence: (kind) =>
      `"${key}" is not an option of ${kind}<T>(). The options are group and binding. ${remedy}`,
  };
}
