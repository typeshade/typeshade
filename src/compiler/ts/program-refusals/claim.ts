const REMEDY = /(?<=\.) (?:Write|Declare) /;

export function claimOf(sentence: string): string {
  const remedy = REMEDY.exec(sentence);
  return remedy === null ? sentence : sentence.slice(0, remedy.index);
}
