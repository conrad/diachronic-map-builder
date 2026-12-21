import type { Scene } from './scene.ts';
import type { DiachronicMap, MapEdge, MapPoint } from './schema.ts';

/** What a selection brings forward. Everything else on the map is faded. */
export interface Focus {
  /** Ids of the selected point, the points at the other end of `edges`, and the selected point's milestones. */
  related: Set<string>;
  /** Edges touching the selected point whose other end is on the map, including `focus` edges. */
  edges: MapEdge[];
  /** Milestones of the selected point that are on the map. */
  milestones: MapPoint[];
}

/**
 * The focus for a selected point, or null when nothing, a milestone, or something other than a point is selected. Pure, like
 * `sceneAt`. An `always` edge counts only while it is in the scene; a `focus` edge counts whenever both its ends are.
 */
export function focusOf(map: DiachronicMap, scene: Scene, selectedId: string | null): Focus | null {
  const selected = map.points.find((point) => point.id === selectedId);
  if (!selected || selected.parent) return null;
  const onMap = new Map(scene.points.map(({ point }) => [point.id, point]));
  const inScene = new Set(scene.edges.map(({ edge }) => edge.id));
  const edges = map.edges.filter((edge) => {
    if (edge.from !== selectedId && edge.to !== selectedId) return false;
    const other = onMap.get(edge.from === selectedId ? edge.to : edge.from);
    if (!other || other.parent) return false;
    return edge.visibility === 'focus' || inScene.has(edge.id);
  });
  const milestones = scene.points.map(({ point }) => point).filter((point) => point.parent === selectedId);
  const related = new Set([
    selected.id,
    ...edges.flatMap((edge) => [edge.from, edge.to]),
    ...milestones.map((m) => m.id),
  ]);
  return { related, edges, milestones };
}
