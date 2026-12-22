import type { MappedSpan, SilencedUse } from './types.js';

export function isSilenced(
  silenced: readonly SilencedUse[],
  { file, start, end }: MappedSpan,
  message: string,
): boolean {
  return silenced.some((u) => {
    if (u.file !== file.name) return false;
    if (u.nameOnly) return u.start === start && u.end === end;
    return (
      u.start === start || (u.start >= start && u.end <= end && message.includes(`"${u.name}"`))
    );
  });
}
