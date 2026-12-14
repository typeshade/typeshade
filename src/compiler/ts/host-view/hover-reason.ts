const REFERENCE =
  /\s*\((?:Rules? \d|change \d|Amendments? A\d|proposal \d|issue #|TS\d{4})[^)]*\)/g;
const CLAUSE =
  /;\s*(?:#\d+,[^;()]*|proposal \d{4}[^;()]*|no proposal adds it yet|roadmap item \d+ adds it)/g;
const MILESTONE = /\s+at milestone \d+ of change \d+/g;

export const hoverReason = (reason: string): string =>
  reason.replace(CLAUSE, '').replace(REFERENCE, '').replace(MILESTONE, '');
