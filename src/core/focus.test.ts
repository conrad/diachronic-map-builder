import { describe, expect, it } from 'vitest';
import { startOf } from './dates.ts';
import { fixtureMap } from './fixture.ts';
import { focusOf } from './focus.ts';
import { sceneAt } from './scene.ts';

const point = (id: string, start: string, extra: object = {}) => ({
  id,
  label: id.toUpperCase(),
  at: [0.5, 0.5] as [number, number],
  start,
  ...extra,
});
const edge = (id: string, from: string, to: string, start: string, extra: object = {}) => ({
  id,
  from,
  to,
  start,
  ...extra,
});

const map = fixtureMap({
  territories: [],
  points: [
    point('a', '10 CE'),
    point('b', '10 CE'),
    point('c', '10 CE'),
    point('late', '90 CE'),
    point('a-home', '20 CE', { parent: 'a' }),
    point('a-later', '95 CE', { parent: 'a' }),
    point('b-home', '20 CE', { parent: 'b' }),
  ],
  edges: [
    edge('a-b', 'a', 'b', '10 CE'),
    edge('c-a', 'c', 'a', '10 CE', { visibility: 'focus' }),
    edge('a-late', 'a', 'late', '90 CE'),
    // A focus edge is in no scene while paused, so only the other end decides.
    edge('a-late-focus', 'a', 'late', '10 CE', { visibility: 'focus' }),
    edge('b-c', 'b', 'c', '10 CE'),
  ],
});
const scene = sceneAt(map, startOf({ year: 50 }));
const ids = (items: { id: string }[]) => items.map((item) => item.id).sort();

describe('focusOf', () => {
  it('returns null with nothing selected', () => {
    expect(focusOf(map, scene, null)).toBeNull();
    expect(focusOf(map, scene, 'nowhere')).toBeNull();
    // A milestone is not something a selection focuses on.
    expect(focusOf(map, scene, 'a-home')).toBeNull();
  });

  it('collects edges in both directions', () => {
    const focus = focusOf(map, scene, 'a');
    expect(ids(focus?.edges ?? [])).toEqual(['a-b', 'c-a']);
    expect([...(focus?.related ?? [])].sort()).toEqual(['a', 'a-home', 'b', 'c']);
  });

  it('ignores edges to points not on the map', () => {
    const focus = focusOf(map, scene, 'a');
    expect(focus?.edges.some((e) => e.id === 'a-late')).toBe(false);
    expect(focus?.edges.some((e) => e.id === 'a-late-focus')).toBe(false);
    expect(focus?.related.has('late')).toBe(false);
    // Once it appears, it counts.
    const later = focusOf(map, sceneAt(map, startOf({ year: 91 })), 'a');
    expect(later?.related.has('late')).toBe(true);
  });

  it('includes only milestones of the selected point', () => {
    expect(ids(focusOf(map, scene, 'a')?.milestones ?? [])).toEqual(['a-home']);
    expect(ids(focusOf(map, scene, 'b')?.milestones ?? [])).toEqual(['b-home']);
    expect(focusOf(map, scene, 'c')?.milestones).toEqual([]);
  });
});
