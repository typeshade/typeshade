const ROOTED = /^(?:\/|[A-Za-z]:\/|file:\/\/)/;
const TYPESCRIPT_EXTENSION = /\.[cm]?ts$/;

export function programNameOf(hostName: string): string {
  const slashed = hostName.replaceAll('\\', '/');
  const rooted = ROOTED.test(slashed) ? slashed : `/host/${slashed.replaceAll(':', '/')}`;
  return TYPESCRIPT_EXTENSION.test(rooted) ? rooted : `${rooted}.ts`;
}
