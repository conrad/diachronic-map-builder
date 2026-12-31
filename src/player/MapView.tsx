import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_COLOR,
  edgeGeometry,
  type Focus,
  formatSpan,
  type MapPoint,
  type Place,
  type PlaceRow,
  type Position,
  placeRows,
  type Scene,
  toPixels,
} from '../core/index.ts';
import { Card } from './Card.tsx';
import { clearWidths } from './cardText.ts';
import { DIM, emphasis, FADE } from './emphasis.ts';
import type { LoadedMap } from './loadMap.ts';
import { COMPACT_WIDTH, circleRadius, PlaceCircle } from './PlaceCircle.tsx';
import {
  arrivalScale,
  type Column,
  columnCurve,
  countOf,
  layOutPlaces,
  opacitiesOf,
  type PointVisual,
  rowsUnder,
  type Side,
  textPlacement,
} from './placeLayout.ts';

/** Screen position of the background's top-left corner, and screen pixels per background pixel. */
interface View {
  x: number;
  y: number;
  k: number;
}

const MAX_ZOOM = 12;

interface Props extends LoadedMap {
  scene: Scene;
  /** What the selection brings forward; everything else is faded. Null when nothing is selected. */
  focus: Focus | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Drawn over the map in background pixel space. */
  inspector: ReactNode;
}

export function MapView({ map, url, shapes, scene, focus, selectedId, onSelect, inspector }: Props) {
  const { background } = map;
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const fitted = Math.min(size.width / background.width, size.height / background.height);

  const constrain = ({ x, y, k }: View): View => {
    const axis = (offset: number, content: number, frame: number) =>
      content <= frame ? (frame - content) / 2 : Math.min(0, Math.max(frame - content, offset));
    return { k, x: axis(x, background.width * k, size.width), y: axis(y, background.height * k, size.height) };
  };
  // Until the viewer zooms or pans, the whole background stays fitted to the window.
  const current = constrain(view && view.k > fitted ? view : { x: 0, y: 0, k: fitted });

  const zoomAt = (x: number, y: number, factor: number) => {
    const k = Math.min(Math.max(current.k * factor, fitted), fitted * MAX_ZOOM);
    const ratio = k / current.k;
    setView(k === fitted ? null : constrain({ k, x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio }));
  };
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;

  useLayoutEffect(() => {
    const element = svg.current as SVGSVGElement;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Cards are measured in the font they are drawn in: the map's theme font, set on the player, not the page's.
  const [sans, setSans] = useState('sans-serif');
  useLayoutEffect(() => {
    const style = getComputedStyle(svg.current as SVGSVGElement);
    setSans(style.getPropertyValue('--sans').trim() || style.fontFamily);
  }, [map.theme]);
  // A font that finishes loading measures differently from the fallback that stood in for it.
  const [, setFontsLoaded] = useState(0);
  useEffect(() => {
    const remeasure = () => {
      clearWidths();
      setFontsLoaded((count) => count + 1);
    };
    document.fonts?.addEventListener('loadingdone', remeasure);
    return () => document.fonts?.removeEventListener('loadingdone', remeasure);
  }, []);

  useEffect(() => {
    const element = svg.current as SVGSVGElement;
    // React attaches wheel listeners passively, which would not allow preventDefault.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      zoomRef.current(
        event.clientX - box.left,
        event.clientY - box.top,
        Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)),
      );
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const drag = useRef<{ x: number; y: number; from: View } | null>(null);
  /** Whether the last press was a drag, so that the click it ends with can be ignored. */
  const dragged = useRef(false);
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, from: current };
    dragged.current = false;
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const started = drag.current;
    if (!started) return;
    const [dx, dy] = [event.clientX - started.x, event.clientY - started.y];
    if (!dragged.current && Math.hypot(dx, dy) < 4) return;
    if (!dragged.current) event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = true;
    // A fitted map has nowhere to go, and storing a view would stop it refitting when the window changes.
    if (started.from.k <= fitted) return;
    setView(constrain({ ...started.from, x: started.from.x + dx, y: started.from.y + dy }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const toScreen = (position: Position): Position => {
    const [x, y] = toPixels(background, position);
    return [x * current.k + current.x, y * current.k + current.y];
  };
  const positions = new Map(map.points.map((point) => [point.id, toScreen(point.at)]));
  const markerRadius = new Map(map.points.map((point) => [point.id, radiusOf(point)]));
  const visuals = new Map(scene.points.map(({ point, visual }) => [point.id, visual]));
  const columns = layOutPlaces(map.places, placeRows(map, new Set(visuals.keys())), toScreen);
  // A narrow map shows each place as a circle with a count, and leaves the names to the panel.
  const compact = size.width > 0 && size.width < COMPACT_WIDTH;
  // Edges meet a listed name at its inner end, beside the place dot, or the edge of its place's circle.
  const columnOf = new Map<string, Column>();
  for (const column of columns) {
    // An arriving name swells its place's circle, and arrows stop clear of the circle as drawn.
    const radius = circleRadius(countOf(column)) * arrivalScale(column, visuals);
    for (const row of column.rows) {
      if (row.kind !== 'point') continue;
      positions.set(row.id, compact ? column.dot : (column.positions.get(row.id) as Position));
      markerRadius.set(row.id, compact ? radius : 0);
      columnOf.set(row.id, column);
    }
  }
  // Which way a card opens: away from the column its point is listed in, and above anything else.
  const cardSides = new Map<string, Side>();
  for (const column of columns) {
    for (const row of column.rows) if (row.kind === 'point') cardSides.set(row.id, column.side);
  }
  const pointsById = new Map(map.points.map((point) => [point.id, point]));
  const placesById = new Map(map.places.map((place) => [place.id, place]));
  const dimmed = new Set(scene.points.filter((entry) => entry.dimmed).map(({ point }) => point.id));
  const faded = (id: string) => focus !== null && !focus.related.has(id);
  const isFaded = (column: Column) => !rowsUnder(column, column.place.id).some((id) => !faded(id));
  // Focus edges are only in the scene while arriving. The selection draws the rest settled.
  const edges = [
    ...scene.edges,
    ...(focus?.edges ?? [])
      .filter((edge) => !scene.edges.some((e) => e.edge.id === edge.id))
      .map((edge) => ({ edge, visual: { drawn: 1, opacity: 1 } })),
  ];
  const focusEdges = new Set(focus?.edges.map((edge) => edge.id));
  const milestones = layOutMilestones(scene, pointsById, placesById, toScreen);
  // A milestone's card opens from where it is drawn, which may be beside another place's dot.
  for (const { point, at } of milestones) positions.set(point.id, at);

  return (
    <div className="map">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: clicking away closes the panel; Escape does the same. */}
      {/* biome-ignore lint/a11y/useSemanticElements: SVG has no fieldset. */}
      <svg
        ref={svg}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(event) => {
          if (dragged.current) event.stopPropagation();
          dragged.current = false;
        }}
        onClick={() => !inspector && onSelect(null)}
        role="group"
        aria-label={map.title}
      >
        <defs>
          <clipPath id="frame">
            <rect width={background.width} height={background.height} />
          </clipPath>
        </defs>
        <g transform={`translate(${current.x} ${current.y}) scale(${current.k})`} clipPath="url(#frame)">
          <image
            href={url(background.image)}
            width={background.width}
            height={background.height}
            preserveAspectRatio="none"
          />
          {scene.territories.map(({ territory, opacity, layers }) => (
            <g key={territory.id} opacity={opacity} className="territory" data-id={territory.id}>
              {layers.map((layer) => (
                <path
                  key={layer.geometry}
                  d={shapes.get(layer.geometry)}
                  fill={layer.color}
                  stroke={layer.color}
                  opacity={layer.opacity}
                  fillRule="evenodd"
                />
              ))}
            </g>
          ))}
        </g>
        {/* Edges and points are placed in screen space so they keep their size at any zoom. */}
        {(compact ? [] : columns).map((column) => (
          <PlaceDot
            key={column.place.id}
            column={column}
            visuals={visuals}
            opacities={opacitiesOf(column, visuals)}
            faded={faded}
            dimmed={dimmed}
          />
        ))}
        {edges.map(({ edge, visual }) => {
          const from = positions.get(edge.from) as Position;
          const to = positions.get(edge.to) as Position;
          const column = columnOf.get(edge.from);
          const samePlace = column !== undefined && column === columnOf.get(edge.to);
          // Both ends share a circle, so the line would have no length.
          if (samePlace && compact) return null;
          // A place can have several columns, each with its names' inner ends in line.
          const sameColumn = samePlace && from[0] === to[0];
          const { path, tip, angle } = edgeGeometry(
            from,
            to,
            sameColumn ? columnCurve(column, from, to) : edge.curve,
            visual.drawn,
            edge.arrow ? (markerRadius.get(edge.to) ?? 0) + 3 : 0,
          );
          const edgeFaded = focus !== null && !focusEdges.has(edge.id);
          return (
            <g
              key={edge.id}
              className={`edge ambient-${edge.ambient}${edgeFaded ? ' faded' : ''}`}
              data-id={edge.id}
              opacity={visual.opacity * (edgeFaded ? FADE : 1)}
            >
              <path d={path} className="edge-halo" strokeWidth={edge.width + 2.5} />
              <path
                d={path}
                className="edge-line"
                stroke={edge.color}
                strokeWidth={edge.width}
                strokeDasharray={edge.dashed || edge.ambient === 'flow' ? '7 5' : undefined}
              />
              {edge.arrow && visual.drawn > 0 && (
                <path
                  d="M2 0L-9 -5.5L-6 0L-9 5.5Z"
                  fill={edge.color}
                  transform={`translate(${tip.join(' ')}) rotate(${angle}) translate(-2 0)`}
                />
              )}
            </g>
          );
        })}
        {milestones.map((milestone) => (
          <MilestoneMarker key={milestone.point.id} {...milestone} />
        ))}
        {scene.points.map(({ point, visual }) =>
          point.place || point.parent ? null : (
            <Marker
              key={point.id}
              point={point}
              at={positions.get(point.id) as Position}
              visual={visual}
              thumbnail={thumbnailOf(point, url)}
              selected={point.id === selectedId}
              faded={faded(point.id)}
              dimmed={dimmed.has(point.id)}
              onSelect={() => onSelect(point.id)}
            />
          ),
        )}
        {compact &&
          columns.map((column) => (
            <PlaceCircle
              key={column.place.id}
              place={column.place}
              at={column.dot}
              count={countOf(column)}
              opacity={(opacitiesOf(column, visuals).get(column.place.id) ?? 1) * (isFaded(column) ? FADE : 1)}
              scale={arrivalScale(column, visuals)}
              selected={column.place.id === selectedId}
              ringed={
                column.place.id === selectedId || rowsUnder(column, column.place.id).some((id) => id === selectedId)
              }
              faded={isFaded(column)}
              onSelect={() => onSelect(column.place.id)}
            />
          ))}
        {(compact ? [] : columns).map((column) =>
          column.rows.map((row) =>
            row.kind === 'heading' ? (
              <Heading
                key={row.id}
                row={row}
                column={column}
                opacity={opacitiesOf(column, visuals).get(row.id) ?? 1}
                faded={!rowsUnder(column, row.id).some((id) => !faded(id))}
              />
            ) : (
              <NameRow
                key={row.id}
                point={pointsById.get(row.id) as MapPoint}
                column={column}
                visual={visuals.get(row.id) as PointVisual}
                selected={row.id === selectedId}
                faded={faded(row.id)}
                dimmed={dimmed.has(row.id)}
                onSelect={() => onSelect(row.id)}
              />
            ),
          ),
        )}
        {scene.points.map(({ point, visual }) =>
          visual.card > 0 && !compact ? (
            <Card
              key={point.id}
              point={point}
              visual={visual}
              anchor={positions.get(point.id) as Position}
              side={cardSides.get(point.id)}
              image={thumbnailOf(point, url)}
              sans={sans}
            />
          ) : null,
        )}
        {inspector && <g transform={`translate(${current.x} ${current.y}) scale(${current.k})`}>{inspector}</g>}
      </svg>
      <div className="zoom">
        <button type="button" aria-label="Zoom in" onClick={() => zoomAt(size.width / 2, size.height / 2, 1.5)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomAt(size.width / 2, size.height / 2, 1 / 1.5)}>
          −
        </button>
      </div>
    </div>
  );
}

const FADE_LEAD = 0.08;
const LEAD = 0.4;

/** A smooth line that leaves the dot along the column's direction and arrives level with the row. */
function leaderPath([x0, y0]: Position, [x1, y1]: Position): string {
  return `M${x0} ${y0}C${x0 + (x1 - x0) * 0.4} ${y0} ${x0 + (x1 - x0) * 0.5} ${y1} ${x1} ${y1}`;
}

/** The place dot and the leader lines from it to each name, drawn under edges and names. */
function PlaceDot({
  column,
  visuals,
  opacities,
  faded,
  dimmed,
}: {
  column: Column;
  visuals: Map<string, PointVisual>;
  opacities: Map<string, number>;
  faded: (id: string) => boolean;
  dimmed: ReadonlySet<string>;
}) {
  const { place, dot, side, rows, positions } = column;
  const placeFaded = !rowsUnder(column, place.id).some((id) => !faded(id));
  return (
    <g className="place" data-id={place.id}>
      {/* Names below a dot are centered under it, which joins them to it well enough; lines would cross the names. */}
      {rows.map((row) =>
        row.kind === 'point' && side !== 'below' ? (
          <path
            key={row.id}
            className="lead"
            d={leaderPath(dot, positions.get(row.id) as Position)}
            stroke={row.color}
            opacity={
              (faded(row.id) ? FADE_LEAD : LEAD) * (dimmed.has(row.id) ? DIM : 1) * (visuals.get(row.id)?.opacity ?? 1)
            }
          />
        ) : null,
      )}
      <circle
        cx={dot[0]}
        cy={dot[1]}
        r={4.5}
        fill={place.color ?? DEFAULT_COLOR}
        className={`place-dot${placeFaded ? ' faded' : ''}`}
        opacity={(opacities.get(place.id) ?? 1) * (placeFaded ? FADE : 1)}
      />
    </g>
  );
}

function Heading({ row, column, opacity, faded }: { row: PlaceRow; column: Column; opacity: number; faded: boolean }) {
  const [x, y] = column.positions.get(row.id) as Position;
  const text = textPlacement(column.side);
  return (
    <text
      className={`area${faded ? ' faded' : ''}`}
      data-id={row.id}
      x={x + text.x}
      y={y + text.y}
      textAnchor={text.textAnchor}
      dominantBaseline="central"
      fill={row.color}
      opacity={opacity * (faded ? FADE : 1)}
    >
      {row.label.toUpperCase()}
    </text>
  );
}

interface NameRowProps {
  point: MapPoint;
  column: Column;
  visual: PointVisual;
  selected: boolean;
  faded: boolean;
  dimmed: boolean;
  onSelect: () => void;
}

/** A point listed by name in its place's column. It grows from its inner end, so `pop` still works. */
function NameRow({ point, column, visual, selected, faded, dimmed, onSelect }: NameRowProps) {
  const at = column.positions.get(point.id) as Position;
  const text = textPlacement(column.side);
  return (
    <g
      className={`name${selected ? ' selected' : ''}${faded ? ' faded' : ''}${dimmed ? ' dimmed' : ''}`}
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity * emphasis(faded, dimmed)}
      {...selectable(point, selected, onSelect)}
    >
      <text {...text} dominantBaseline="central">
        {point.marker === 'star' && (
          <tspan className="star" fill={point.color}>
            ★{' '}
          </tspan>
        )}
        {point.label}
      </text>
    </g>
  );
}

/** Button behavior shared by markers and names. */
function selectable(point: MapPoint, selected: boolean, onSelect: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': `${point.label}, ${formatSpan(point.start, point.end)}`,
    'aria-pressed': selected,
    onClick: (event: MouseEvent) => {
      event.stopPropagation();
      onSelect();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      onSelect();
    },
  };
}

/** A five-pointed star with the given outer radius, pointing up. */
function starPath(radius: number): string {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? radius * 0.45 : radius;
    const angle = (Math.PI * i) / 5 - Math.PI / 2;
    return `${(r * Math.cos(angle)).toFixed(2)} ${(r * Math.sin(angle)).toFixed(2)}`;
  });
  return `M${corners.join('L')}Z`;
}

const radiusOf = (point: MapPoint) => (point.media.some((item) => item.type === 'image') ? 17 : 7);

function thumbnailOf(point: MapPoint, url: LoadedMap['url']): string | null {
  const image = point.media.find((item) => item.type === 'image');
  return image ? url(image.src) : null;
}

interface MarkerProps {
  point: MapPoint;
  at: Position;
  visual: PointVisual;
  thumbnail: string | null;
  selected: boolean;
  faded: boolean;
  dimmed: boolean;
  onSelect: () => void;
}

function Marker({ point, at, visual, thumbnail, selected, faded, dimmed, onSelect }: MarkerProps) {
  const radius = radiusOf(point);
  const gap = radius + 6;
  const label = {
    right: { x: gap, y: 0, textAnchor: 'start' },
    left: { x: -gap, y: 0, textAnchor: 'end' },
    top: { x: 0, y: -gap - 5, textAnchor: 'middle' },
    bottom: { x: 0, y: gap + 7, textAnchor: 'middle' },
  }[point.labelSide] as { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' };

  return (
    <g
      className={`marker ambient-${point.ambient}${faded ? ' faded' : ''}${dimmed ? ' dimmed' : ''}`}
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity * emphasis(faded, dimmed)}
      {...selectable(point, selected, onSelect)}
    >
      {point.marker === 'star' ? (
        <path className="pulse" d={starPath(radius)} fill={point.color} />
      ) : (
        <circle className="pulse" r={radius} fill={point.color} />
      )}
      {selected && <circle r={radius + 5} className="selection" stroke={point.color} />}
      {point.marker === 'star' ? (
        <path d={starPath(radius)} fill={point.color} className="dot" />
      ) : (
        <circle r={radius} fill={point.color} className="dot" />
      )}
      {thumbnail && (
        <image
          href={thumbnail}
          x={-radius + 2}
          y={-radius + 2}
          width={radius * 2 - 4}
          height={radius * 2 - 4}
          preserveAspectRatio="xMidYMid slice"
          style={{ clipPath: 'circle(50%)' }}
        />
      )}
      <text {...label} dominantBaseline="central">
        {point.label}
      </text>
    </g>
  );
}

const MILESTONE = { radius: 4, gap: 14, step: 16 };

interface Milestone {
  point: MapPoint;
  at: Position;
  visual: PointVisual;
  label: { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' };
}

/**
 * Where the milestones in the scene are drawn. One in another place sits beside that place's dot, on the side away
 * from its column, stacked when there are several; one without a place sits at its own position. One in the same
 * place as its parent is not drawn, because the panel lists it.
 */
function layOutMilestones(
  scene: Scene,
  pointsById: Map<string, MapPoint>,
  placesById: Map<string, Place>,
  toScreen: (position: Position) => Position,
): Milestone[] {
  const stacked = new Map<string, number>();
  return scene.points.flatMap(({ point, visual }) => {
    if (!point.parent) return [];
    const place = point.place === undefined ? undefined : placesById.get(point.place);
    if (place && place.id === pointsById.get(point.parent)?.place) return [];
    const { radius, gap, step } = MILESTONE;
    if (!place) {
      const label = {
        right: { x: gap - 4, y: 0, textAnchor: 'start' },
        left: { x: -gap + 4, y: 0, textAnchor: 'end' },
        top: { x: 0, y: -gap, textAnchor: 'middle' },
        bottom: { x: 0, y: gap, textAnchor: 'middle' },
      }[point.labelSide] as Milestone['label'];
      return { point, at: toScreen(point.at), visual, label };
    }
    const n = stacked.get(place.id) ?? 0;
    stacked.set(place.id, n + 1);
    const [x, y] = toScreen(place.at);
    const { side } = place.column;
    if (side === 'below') {
      return { point, at: [x, y - gap - n * step], visual, label: { x: radius + 5, y: 0, textAnchor: 'start' } };
    }
    const away = side === 'right' ? -1 : 1;
    return {
      point,
      at: [x + away * gap, y + n * step],
      visual,
      label: { x: away * (radius + 5), y: 0, textAnchor: away < 0 ? 'end' : 'start' },
    };
  });
}

/** A milestone of the selected point: a small dot with its name, drawn only while that point is selected. */
function MilestoneMarker({ point, at, visual, label }: Milestone) {
  return (
    <g
      className="milestone"
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity}
    >
      <circle r={MILESTONE.radius} fill={point.color} />
      <text {...label} dominantBaseline="central">
        {point.label}
      </text>
    </g>
  );
}
