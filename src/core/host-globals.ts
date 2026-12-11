import type { ConsoleMethod } from './console.js';

export type HostConsole = Readonly<Record<ConsoleMethod, (...args: unknown[]) => void>>;

export interface HostUrl {
  readonly protocol: string;
  readonly hostname: string;
  readonly origin: string;
  readonly pathname: string;
}

export type HostUrlConstructor = new (input: string) => HostUrl;

export interface HostNavigator {
  readonly userAgent?: string;
}

export function hostGlobal<T>(name: string): T {
  return Reflect.get(globalThis, name);
}

export function hostConsole(): HostConsole {
  return hostGlobal('console');
}

export function hostUrl(input: string): HostUrl {
  const Url = hostGlobal<HostUrlConstructor>('URL');
  return new Url(input);
}

export function hostNavigator(): HostNavigator | undefined {
  return hostGlobal('navigator');
}
