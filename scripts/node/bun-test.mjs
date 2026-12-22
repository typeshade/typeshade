// The part of `bun:test` that the files of the Node leg use, on `node:test` and the `expect`
// package (`bun-test-shim.mjs`). A name that a file of the leg needs and this module lacks fails at
// import, so nothing is skipped in silence.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as nodeTest from 'node:test';
import { expect as expectPackage } from 'expect';

// `expect.assertions(n)` and `expect.hasAssertions()` need a runner that checks the count when a
// test ends, and `node:test` does not, so a test that uses them would pass with no assertion.
const UNCOUNTED = new Set(['assertions', 'hasAssertions']);

export const expect = new Proxy(expectPackage, {
  get(target, key, receiver) {
    if (UNCOUNTED.has(key))
      return () => {
        throw new Error(
          `expect.${String(key)}() is not counted under node --test (scripts/node/bun-test.mjs); assert the values instead.`,
        );
      };
    return Reflect.get(target, key, receiver);
  },
});
export const beforeAll = nodeTest.before;
export const afterAll = nodeTest.after;
export const beforeEach = nodeTest.beforeEach;

// The timeout of each test that names none: `TIMEOUT_MS` of `scripts/run-tests.ts`, as `bun test`
// gets it. Node's `--test-timeout` would also time the loading of a whole file.
const DEFAULT_TIMEOUT_MS = 90_000;

// A test function that declares a parameter is a `done` callback under `bun test`, and `node:test`
// would hand it a test context instead and end the test at once.
function noDoneCallback(name, fn) {
  if (typeof fn === 'function' && fn.length > 0)
    throw new Error(
      `The test "${name}" takes a parameter (a done callback); under node --test (scripts/node/bun-test.mjs) return a promise instead.`,
    );
  return fn;
}

const withTimeout = (base) => (name, fn, timeout) =>
  base(
    name,
    { timeout: typeof timeout === 'number' ? timeout : DEFAULT_TIMEOUT_MS },
    noDoneCallback(name, fn),
  );

const shown = (value, conversion) => {
  if (conversion === 's') return String(value);
  if (conversion === 'd' || conversion === 'i') return String(Math.trunc(Number(value)));
  if (conversion === 'f') return String(Number(value));
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
};

export function eachName(name, row, index) {
  let next = 0;
  return name.replace(/%([sdifjop#%])/g, (whole, conversion) => {
    if (conversion === '%') return '%';
    if (conversion === '#') return String(index);
    return next < row.length ? shown(row[next++], conversion) : whole;
  });
}

const eachOf = (base) => (table) => (name, fn, timeout) =>
  table.forEach((entry, index) => {
    const row = Array.isArray(entry) ? entry : [entry];
    withTimeout(base)(eachName(name, row, index), () => fn(...row), timeout);
  });

const testOf = (base) =>
  Object.assign(withTimeout(base), {
    each: eachOf(base),
    skipIf: (skipped) => (skipped ? withTimeout(base.skip) : withTimeout(base)),
  });

export const it = testOf(nodeTest.it);
export const test = testOf(nodeTest.test);
let depth = 0;

// Node reports a `describe` body that throws as a failed suite, counts no failed test for it and
// exits with 0, so the body's error becomes a failing test of the suite.
export const describe = (name, fn) =>
  nodeTest.describe(name, () => {
    depth += 1;
    try {
      return fn();
    } catch (error) {
      nodeTest.it(`the body of "${name}"`, () => {
        throw error;
      });
    } finally {
      depth -= 1;
    }
  });

// `bun test` runs the `afterEach` of a setup file (`--preload`) after those of the test file, and
// the setup files of `scripts/test-groups.ts` (`NODE_PRELOAD`) check the state that the test
// file's own `afterEach` restores. Node runs hooks of one level in the order they were added, and
// a setup file (`--import`) adds its own first, so this module keeps the order of `bun test`.
const fileAfterEach = [];
const setupAfterEach = [];

nodeTest.afterEach(async (...args) => {
  let failure;
  for (const hook of [...fileAfterEach, ...setupAfterEach]) {
    try {
      await hook(...args);
    } catch (error) {
      failure ??= { error };
    }
  }
  if (failure !== undefined) throw failure.error;
});

export function afterEach(fn) {
  if (depth > 0) return nodeTest.afterEach(fn);
  (/\.test\.ts$/.test(callerUrl()) ? fileAfterEach : setupAfterEach).push(fn);
}

function callerUrl() {
  const frames = new Error().stack?.split('\n') ?? [];
  const here = import.meta.url;
  for (const frame of frames) {
    const found = /(file:\/\/[^\s)]+?|\/[^\s():]+?):\d+:\d+\)?$/.exec(frame.trim());
    if (found === null) continue;
    const url = found[1].startsWith('file:') ? found[1] : pathToFileURL(found[1]).href;
    if (url !== here) return url;
  }
  throw new Error('mock.module: cannot find the file that called it');
}

function mockTarget(specifier, from) {
  if (!/^\.{1,2}\//.test(specifier)) return specifier;
  const url = new URL(specifier, from);
  if (url.href.endsWith('.js') && !existsSync(fileURLToPath(url))) {
    const ts = new URL(`${url.href.slice(0, -3)}.ts`);
    if (existsSync(fileURLToPath(ts))) return ts.href;
  }
  return url.href;
}

export const mock = {
  module(specifier, factory) {
    const exports = factory();
    const { default: defaultExport, ...namedExports } = exports;
    nodeTest.mock.module(mockTarget(specifier, callerUrl()), {
      namedExports,
      ...(defaultExport === undefined ? {} : { defaultExport }),
    });
  },
};

function spyOn(object, key) {
  const original = object[key];
  let implementation = original;
  const calls = [];
  const spy = function (...args) {
    calls.push(args);
    return implementation.apply(this, args);
  };
  object[key] = spy;
  return Object.assign(spy, {
    mock: { calls },
    mockImplementation(next) {
      implementation = next;
      return spy;
    },
    mockRestore() {
      object[key] = original;
    },
  });
}

export const vi = { spyOn };
