// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import {
  DIRECT_FORMS,
  HELPER_FORMS,
  NESTED_FORMS,
  entry,
  type BoundForm,
} from '../../testing/const-bind-sources.js';
import { emitModuleAt } from '../../core/backends/wgsl.js';

const NAME = '_c\\d+';
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const spelled = (text: string): RegExp => new RegExp(escape(text).replace('#', NAME));

function bothTakeAndBind(form: BoundForm): string {
  const { result } = bothTake(entry(form.call, form.helpers));
  const wgsl = result.wgsl ?? '';
  expect(wgsl).toMatch(spelled(form.bound));
  expect(wgsl).toMatch(spelled(form.read));
  expect(wgsl).not.toMatch(form.refused);
  return wgsl;
}

function noRefusedExpressionAtEachLevel(form: BoundForm): void {
  const { result } = bothTake(entry(form.call, form.helpers));
  for (const level of ['O0', 'O1', 'O2'] as const) {
    expect(emitModuleAt(result.module, level), level).not.toMatch(form.refused);
  }
}

describe('a constant operand passed through a helper is bound, and both halves take it (Rule 11.27)', () => {
  for (const form of HELPER_FORMS) {
    it(`${form.name}: the default WGSL holds the bound operand`, () => {
      bothTakeAndBind(form);
    });
    it(`${form.name}: O0, O1 and O2 hold no refused constant expression`, () => {
      noRefusedExpressionAtEachLevel(form);
    });
  }

  it('O0 and O1 keep the helper as a function and bind nothing', () => {
    const { result } = bothTake(entry(HELPER_FORMS[0]!.call, HELPER_FORMS[0]!.helpers));
    for (const level of ['O0', 'O1'] as const) {
      const wgsl = emitModuleAt(result.module, level);
      expect(wgsl).toContain('fn root(a: f32) -> f32');
      expect(wgsl).not.toMatch(/let _c\d+/);
    }
    expect(emitModuleAt(result.module, 'O2')).toMatch(/let _c\d+ = -1\.0;/);
  });
});

describe('a nested constant call that the target refuses is bound, and both halves take it (decision D21)', () => {
  for (const form of NESTED_FORMS) {
    it(`${form.name}: the default WGSL holds the bound operand`, () => {
      bothTakeAndBind(form);
    });
    it(`${form.name}: O0, O1 and O2 hold no refused constant expression`, () => {
      noRefusedExpressionAtEachLevel(form);
    });
  }
});

describe('a constant call written in the entry, which both halves take today, is bound (#1876)', () => {
  for (const form of DIRECT_FORMS) {
    it(`${form.name}: the default WGSL holds the bound operand`, () => {
      bothTakeAndBind(form);
    });
    it(`${form.name}: O0, O1 and O2 hold no refused constant expression`, () => {
      noRefusedExpressionAtEachLevel(form);
    });
  }

  it('lists twelve forms', () => {
    expect(DIRECT_FORMS).toHaveLength(12);
  });
});
