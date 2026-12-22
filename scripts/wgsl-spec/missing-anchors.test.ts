import { describe, expect, it } from 'bun:test';
import { idsOf, missingAnchors } from './missing-anchors.js';

const HTML = `<h2 class="heading" data-level="1" id="intro">A</h2>
<span id='single'></span><dfn data-x=1 id=bare>b</dfn><a href="#absent" data-id="not-an-id">c</a>`;

describe('the anchors of the WGSL specification', () => {
  it('reads an id in each of the three ways HTML writes one', () => {
    expect([...idsOf(HTML)]).toEqual(['intro', 'single', 'bare']);
  });

  it('lists each anchor that the page does not hold, with its table and name', () => {
    const tables = {
      functions: { abs: 'intro', clamp: 'absent' },
      types: { vec2: 'not-an-id', f32: 'bare' },
    };
    expect(missingAnchors(HTML, tables)).toEqual([
      { table: 'functions', name: 'clamp', anchor: 'absent' },
      { table: 'types', name: 'vec2', anchor: 'not-an-id' },
    ]);
  });
});
