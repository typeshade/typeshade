import { afterEach, describe, expect, it } from 'bun:test';
import { configure, configuredFp64Flavor, preferredTiers } from '../resident.js';
import { configuredRuntime, requestedDevice } from '../host-entry.js';

const typeProbes = (): void => {
  // @ts-expect-error the key is prefer
  configure({ perfer: ['cpu'] });
};
void typeProbes;

const sentence = (key: string): string =>
  `configure() sets ${key}, which the options object does not take; the options object takes the keys prefer, runtime, limits, features and fp64Flavor.`;

const state = () => ({
  tiers: [...preferredTiers()],
  runtime: configuredRuntime(),
  flavor: configuredFp64Flavor(),
  request: requestedDevice(),
});

const restore = (): void => {
  configure({ runtime: null });
  configure({ limits: {}, features: [] });
  configure({});
};

describe('configure() refuses a key that its options do not take (OD-13)', () => {
  afterEach(restore);

  it.each(['perfer', 'tier', 'fp64flavor'])('refuses %s', (key) => {
    expect(() => configure({ [key]: ['cpu'] } as object)).toThrow(new TypeError(sentence(key)));
  });

  it('refuses a key that holds undefined', () => {
    expect(() => configure({ perfer: undefined } as object)).toThrow(
      new TypeError(sentence('perfer')),
    );
  });

  it('changes nothing when it refuses', () => {
    const before = state();
    expect(() =>
      configure({
        prefer: ['cpu'],
        runtime: { device: {} },
        fp64Flavor: 'integer',
        perfer: ['cpu'],
      } as object),
    ).toThrow(new TypeError(sentence('perfer')));
    expect(state()).toEqual(before);
  });

  it('keeps the tier order and the flavor that were set when it refuses', () => {
    configure({ prefer: ['cpu'], fp64Flavor: 'integer' });
    expect(() => configure({ perfer: ['cpu'] } as object)).toThrow(
      new TypeError(sentence('perfer')),
    );
    expect([...preferredTiers()]).toEqual(['cpu']);
    expect(configuredFp64Flavor()).toBe('integer');
  });

  it('takes each of its keys', () => {
    const device = {};
    configure({ prefer: ['cpu'], fp64Flavor: 'integer' });
    expect([...preferredTiers()]).toEqual(['cpu']);
    expect(configuredFp64Flavor()).toBe('integer');
    configure({ limits: { maxBufferSize: 1024 }, features: ['shader-f16'] });
    expect(requestedDevice()).toEqual({
      limits: { maxBufferSize: 1024 },
      features: ['shader-f16'],
    });
    configure({ runtime: { device } });
    expect(configuredRuntime()?.device).toBe(device);
  });

  it('restores the defaults for an empty object', () => {
    const before = state();
    configure({ prefer: ['cpu'], fp64Flavor: 'integer' });
    configure({});
    expect(state()).toEqual(before);
  });
});
