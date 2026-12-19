import type { Background, Position } from './schema.ts';

export interface Geometry {
  type: string;
  coordinates?: unknown;
  geometries?: Geometry[];
}

export interface FeatureCollection {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: Geometry | null; properties?: unknown }[];
}

type Ring = Position[];

/** Map position to background pixels. All projection knowledge lives in this function and its inverse. */
export function toPixels({ width, height, projection }: Background, [a, b]: Position): Position {
  if (projection.type === 'image') return [a * width, b * height];
  const { west, south, east, north } = projection;
  return [((a - west) / (east - west)) * width, ((north - b) / (north - south)) * height];
}

export function fromPixels({ width, height, projection }: Background, [x, y]: Position): Position {
  if (projection.type === 'image') return [x / width, y / height];
  const { west, south, east, north } = projection;
  return [west + (x / width) * (east - west), north - (y / height) * (north - south)];
}

function polygonsOf(geometry: Geometry | null): Ring[][] {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates as Ring[]];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as Ring[][];
  return (geometry.geometries ?? []).flatMap(polygonsOf);
}

export const ringsOf = (shapes: FeatureCollection): Ring[] =>
  shapes.features.flatMap((feature) => polygonsOf(feature.geometry)).flat();

/** SVG path data for every polygon. Draw it with the evenodd fill rule so holes stay empty. */
export function shapePath(background: Background, shapes: FeatureCollection): string {
  return ringsOf(shapes)
    .map((ring) => {
      const corners = ring.map((position) =>
        toPixels(background, position)
          .map((n) => n.toFixed(2))
          .join(' '),
      );
      return `M${corners.join('L')}Z`;
    })
    .join('');
}

export interface EdgeGeometry {
  path: string;
  tip: Position;
  /** Direction of travel at the tip, in degrees clockwise from the x axis. */
  angle: number;
}

/**
 * A quadratic curve between two pixel positions, cut off at `drawn` (0-1) of the way along.
 * When complete it stops `gap` pixels short, which keeps an arrowhead clear of the marker it points to.
 */
export function edgeGeometry(from: Position, to: Position, curve: number, drawn: number, gap = 0): EdgeGeometry {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const control: Position = [(from[0] + to[0]) / 2 + dy * curve, (from[1] + to[1]) / 2 - dx * curve];
  // Near its end the curve covers twice the distance from control point to end per unit of progress.
  const speed = 2 * Math.hypot(to[0] - control[0], to[1] - control[1]);
  const t = drawn * Math.max(0, 1 - gap / (speed || 1));
  const mix = (p: Position, q: Position): Position => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  // De Casteljau subdivision: these are the exact control points of the first part of the curve.
  const cutControl = mix(from, control);
  const ahead = mix(control, to);
  const tip = mix(cutControl, ahead);
  return {
    path: `M${from.join(' ')}Q${cutControl.join(' ')} ${tip.join(' ')}`,
    tip,
    angle: (Math.atan2(ahead[1] - cutControl[1], ahead[0] - cutControl[0]) * 180) / Math.PI,
  };
}
