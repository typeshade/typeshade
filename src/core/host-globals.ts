import type { ConsoleMethod } from './console.js';
import type { WebGL2RenderingContext } from './gl-types.js';

interface ConsoleCall {
  bivariant(...args: unknown[]): void;
}

export type HostConsole = Readonly<Record<ConsoleMethod, ConsoleCall['bivariant']>>;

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

export interface HostCanvas {
  getContext(kind: 'webgl2'): WebGL2RenderingContext | null;
}

export type HostOffscreenCanvasConstructor = new (width: number, height: number) => HostCanvas;

export interface HostDocument {
  createElement(tag: 'canvas'): HostCanvas;
}

export type HostMessageChannelConstructor = new () => {
  port1: { onmessage: ((event: never) => void) | null; close(): void };
  port2: { postMessage(v: unknown): void };
};

export type HostSetTimeout = (f: () => void, ms: number) => unknown;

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
