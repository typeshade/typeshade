import { describe, expect, it } from 'bun:test';
import type {
  HostConsole,
  HostDocument,
  HostMessageChannelConstructor,
  HostNavigator,
  HostOffscreenCanvasConstructor,
  HostSetTimeout,
  HostUrlConstructor,
} from './host-globals.js';

const assignDomGlobals = (): readonly unknown[] => {
  const hostConsole: HostConsole = console;
  const hostUrlConstructor: HostUrlConstructor = URL;
  const hostNavigator: HostNavigator = navigator;
  const hostOffscreenCanvas: HostOffscreenCanvasConstructor = OffscreenCanvas;
  const hostDocument: HostDocument = document;
  const hostMessageChannel: HostMessageChannelConstructor = MessageChannel;
  const hostSetTimeout: HostSetTimeout = setTimeout;
  return [
    hostConsole,
    hostUrlConstructor,
    hostNavigator,
    hostOffscreenCanvas,
    hostDocument,
    hostMessageChannel,
    hostSetTimeout,
  ];
};

describe('host globals against lib.dom', () => {
  it('assigns each global that a local structural type describes, checked by tsc and not run', () => {
    expect(assignDomGlobals).toBeTypeOf('function');
  });
});
