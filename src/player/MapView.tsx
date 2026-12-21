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
  edgeGeometry,
  formatSpan,
  type MapPoint,
  type Place,
  type PlaceRow,
  type Position,
  placeRows,
  type Scene,
  toPixels,
} from '../core/index.ts';
import type { LoadedMap } from './loadMap.ts';

/** Screen position of the background's top-left corner, and screen pixels per background pixel. */
interface View {
  x: number;
  y: number;
  k: number;
}

const MAX_ZOOM = 12;

interface Props extends LoadedMap {
  scene: Scene;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Drawn over the map in background pixel space. */
  inspector: ReactNode;
}

export function MapView({ map, url, shapes, scene, selectedId, onSelect, inspector }: Props) {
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
  // Edges meet a listed name at its inner end, beside the place dot.
  for (const column of columns) {
    for (const row of column.rows) {
      if (row.kind !== 'point') continue;
      positions.set(row.id, column.positions.get(row.id) as Position);
      markerRadius.set(row.id, 0);
    }
  }
  // Which way a card opens: away from the column its point is listed in, and above anything else.
  const cardSides = new Map<string, Side>();
  for (const column of columns) {
    for (const row of column.rows) if (row.kind === 'point') cardSides.set(row.id, column.side);
  }
  const pointsById = new Map(map.points.map((point) => [point.id, point]));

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
        {columns.map((column) => (
          <PlaceDot key={column.place.id} column={column} visuals={visuals} opacities={opacitiesOf(column, visuals)} />
        ))}
        {scene.edges.map(({ edge, visual }) => {
          const { path, tip, angle } = edgeGeometry(
            positions.get(edge.from) as Position,
            positions.get(edge.to) as Position,
            edge.curve,
            visual.drawn,
            edge.arrow ? (markerRadius.get(edge.to) ?? 0) + 3 : 0,
          );
          return (
            <g key={edge.id} className={`edge ambient-${edge.ambient}`} data-id={edge.id} opacity={visual.opacity}>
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
        {scene.points.map(({ point, visual }) =>
          point.place ? null : (
            <Marker
              key={point.id}
              point={point}
              at={positions.get(point.id) as Position}
              visual={visual}
              thumbnail={thumbnailOf(point, url)}
              selected={point.id === selectedId}
              onSelect={() => onSelect(point.id)}
            />
          ),
        )}
        {columns.map((column) =>
          column.rows.map((row) =>
            row.kind === 'heading' ? (
              <Heading key={row.id} row={row} column={column} opacity={opacitiesOf(column, visuals).get(row.id) ?? 1} />
            ) : (
              <NameRow
                key={row.id}
                point={pointsById.get(row.id) as MapPoint}
                column={column}
                visual={visuals.get(row.id) as PointVisual}
                selected={row.id === selectedId}
                onSelect={() => onSelect(row.id)}
              />
            ),
          ),
        )}
        {scene.points.map(({ point, visual }) =>
          visual.card > 0 ? (
            <Card
              key={point.id}
              point={point}
              visual={visual}
              anchor={positions.get(point.id) as Position}
              side={cardSides.get(point.id)}
              image={thumbnailOf(point, url)}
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

const ROW_HEIGHT = 14;
const HEADING_GAP = 5;
/** From the place dot to the names, when the column has no position of its own. */
const DOT_GAP = 16;
/** From the inner end of a row, where its leader line stops, to its text. */
const NAME_GAP = 5;

type PointVisual = Scene['points'][number]['visual'];
type Side = Place['column']['side'];

/**
 * Screen position of each row's inner end, where its leader line and edges stop. The first row's is `anchor`, and
 * the rest follow downwards, with extra space above each heading after the first row.
 */
export function rowPositions(
  rows: readonly PlaceRow[],
  anchor: Position,
  _side: Side,
  rowHeight = ROW_HEIGHT,
  headingGap = HEADING_GAP,
): Map<string, Position> {
  const result = new Map<string, Position>();
  let y = anchor[1];
  rows.forEach((row, i) => {
    if (i > 0) y += rowHeight + (row.kind === 'heading' ? headingGap : 0);
    result.set(row.id, [anchor[0], y]);
  });
  return result;
}

interface Column {
  place: Place;
  dot: Position;
  side: Side;
  rows: PlaceRow[];
  positions: Map<string, Position>;
}

function layOutPlaces(
  places: readonly Place[],
  rowsByPlace: Map<string, PlaceRow[]>,
  toScreen: (position: Position) => Position,
): Column[] {
  return places.flatMap((place) => {
    const rows = rowsByPlace.get(place.id);
    if (!rows) return [];
    const dot = toScreen(place.at);
    const { side } = place.column;
    let anchor: Position;
    if (place.column.at) anchor = toScreen(place.column.at);
    else if (side === 'below') anchor = [dot[0], dot[1] + DOT_GAP];
    else {
      const height = [...rowPositions(rows, [0, 0], side).values()].at(-1)?.[1] ?? 0;
      anchor = [dot[0] + (side === 'right' ? DOT_GAP : -DOT_GAP), dot[1] - height / 2];
    }
    return { place, dot, side, rows, positions: rowPositions(rows, anchor, side) };
  });
}

/** Where a row's text goes relative to its inner end, and how it is aligned. */
function textPlacement(side: Side) {
  if (side === 'right') return { x: NAME_GAP, y: 0, textAnchor: 'start' as const };
  if (side === 'left') return { x: -NAME_GAP, y: 0, textAnchor: 'end' as const };
  return { x: 0, y: ROW_HEIGHT / 2, textAnchor: 'middle' as const };
}

/** A smooth line that leaves the dot along the column's direction and arrives level with the row. */
function leaderPath([x0, y0]: Position, [x1, y1]: Position, side: Side): string {
  if (side === 'below') return `M${x0} ${y0}C${x0} ${y0 + (y1 - y0) * 0.4} ${x1} ${y0 + (y1 - y0) * 0.5} ${x1} ${y1}`;
  return `M${x0} ${y0}C${x0 + (x1 - x0) * 0.4} ${y0} ${x0 + (x1 - x0) * 0.5} ${y1} ${x1} ${y1}`;
}

/** The place dot and the leader lines from it to each name, drawn under edges and names. */
function PlaceDot({
  column,
  visuals,
  opacities,
}: {
  column: Column;
  visuals: Map<string, PointVisual>;
  opacities: Map<string, number>;
}) {
  const { place, dot, side, rows, positions } = column;
  return (
    <g className="place" data-id={place.id}>
      {rows.map((row) =>
        row.kind === 'point' ? (
          <path
            key={row.id}
            className="lead"
            d={leaderPath(dot, positions.get(row.id) as Position, side)}
            stroke={row.color}
            opacity={0.4 * (visuals.get(row.id)?.opacity ?? 1)}
          />
        ) : null,
      )}
      <circle
        cx={dot[0]}
        cy={dot[1]}
        r={4.5}
        fill={place.color ?? '#7a1f1f'}
        className="place-dot"
        opacity={opacities.get(place.id) ?? 1}
      />
    </g>
  );
}

/**
 * How present a place's dot and each of its headings are: as much as the most present name they belong to, so a
 * new place or group never shows before its first name does. Keyed by place id and heading id.
 */
function opacitiesOf(column: Column, visuals: Map<string, PointVisual>): Map<string, number> {
  const result = new Map<string, number>();
  let heading: string | null = null;
  let all = 0;
  for (const row of column.rows) {
    if (row.kind === 'heading') {
      heading = row.id;
      result.set(row.id, 0);
      continue;
    }
    const opacity = visuals.get(row.id)?.opacity ?? 0;
    all = Math.max(all, opacity);
    // Ungrouped names come first, before any heading.
    if (heading) result.set(heading, Math.max(result.get(heading) ?? 0, opacity));
  }
  result.set(column.place.id, all);
  return result;
}

function Heading({ row, column, opacity }: { row: PlaceRow; column: Column; opacity: number }) {
  const [x, y] = column.positions.get(row.id) as Position;
  const text = textPlacement(column.side);
  return (
    <text
      className="area"
      x={x + text.x}
      y={y + text.y}
      textAnchor={text.textAnchor}
      dominantBaseline="central"
      fill={row.color}
      opacity={opacity}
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
  onSelect: () => void;
}

/** A point listed by name in its place's column. It grows from its inner end, so `pop` still works. */
function NameRow({ point, column, visual, selected, onSelect }: NameRowProps) {
  const at = column.positions.get(point.id) as Position;
  const text = textPlacement(column.side);
  return (
    <g
      className={`name${selected ? ' selected' : ''}`}
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity}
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
  onSelect: () => void;
}

function Marker({ point, at, visual, thumbnail, selected, onSelect }: MarkerProps) {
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
      className={`marker ambient-${point.ambient}`}
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity}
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

const CARD = { width: 225, minHeight: 70, image: 54, pad: 8, gap: 20, lift: 90, titleLine: 16, line: 15 };

let canvas: CanvasRenderingContext2D | null = null;
/** Width in pixels of text in the given font, measured rather than guessed from character counts. */
function measure(text: string, font: string): number {
  canvas ??= document.createElement('canvas').getContext('2d');
  if (!canvas) return text.length * 7;
  canvas.font = font;
  return canvas.measureText(text).width;
}

/** The text cut with an ellipsis until it fits. */
function ellipsize(text: string, width: number, font: string): string {
  if (measure(text, font) <= width) return text;
  let end = text.length;
  while (end > 1 && measure(`${text.slice(0, end).trimEnd()}…`, font) > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** Breaks text into at most `maxLines` lines that fit, at spaces where it can. The last line gets any ellipsis. */
function wrap(text: string, width: number, font: string, maxLines: number): string[] {
  const lines: string[] = [];
  let rest = text;
  while (lines.length < maxLines - 1 && measure(rest, font) > width) {
    const words = rest.split(' ');
    let line = words[0] as string;
    let used = 1;
    while (used < words.length && measure(`${line} ${words[used]}`, font) <= width) line += ` ${words[used++]}`;
    if (measure(line, font) > width) break;
    lines.push(line);
    rest = words.slice(used).join(' ');
  }
  lines.push(ellipsize(rest, width, font));
  return lines;
}

interface CardProps {
  point: MapPoint;
  visual: PointVisual;
  anchor: Position;
  /** The side of the column the point is listed in, or undefined when it is a plain marker. */
  side: Side | undefined;
  image: string | null;
}

/**
 * A card announcing an arrival. It grows from the point's anchor, beside the name or above the marker. The name
 * wraps to two lines and the rest is cut with an ellipsis, so nothing draws outside the card.
 */
function Card({ point, visual, anchor, side, image }: CardProps) {
  const { width, pad } = CARD;
  const textLeft = pad + (image ? CARD.image + pad : 0);
  const room = width - textLeft - pad;
  const sans = typeof document === 'undefined' ? 'sans-serif' : getComputedStyle(document.body).fontFamily;
  const titles = wrap(point.label, room, `700 13px ${sans}`, 2);
  const lines = (point.card ?? []).map((line) => ellipsize(line, room, `11px ${sans}`));
  const content = titles.length * CARD.titleLine + lines.length * CARD.line;
  const height = Math.max(CARD.minHeight, content + pad * 2);
  let x = -width / 2;
  let y = -CARD.lift - height / 2;
  if (side === 'right') [x, y] = [-CARD.gap - width, -height / 2];
  else if (side === 'left') [x, y] = [CARD.gap, -height / 2];
  const clip = `card-clip-${point.id}`;
  const top = y + (height - content) / 2;
  return (
    <g
      className="card"
      data-id={point.id}
      transform={`translate(${anchor.join(' ')}) scale(${visual.card})`}
      opacity={Math.min(1, visual.card * 2)}
    >
      <clipPath id={clip}>
        <rect x={x} y={y} width={width} height={height} rx={8} />
      </clipPath>
      <rect className="card-box" x={x} y={y} width={width} height={height} rx={8} />
      <g clipPath={`url(#${clip})`}>
        {image && (
          <image
            href={image}
            x={x + pad}
            y={y + (height - CARD.image) / 2}
            width={CARD.image}
            height={CARD.image}
            preserveAspectRatio="xMidYMid slice"
            style={{ clipPath: 'inset(0 round 6px)' }}
          />
        )}
        {titles.map((line, i) => (
          <text
            key={line}
            className="card-title"
            x={x + textLeft}
            y={top + CARD.titleLine * (i + 0.5)}
            dominantBaseline="central"
          >
            {line}
          </text>
        ))}
        {lines.map((line, i) => (
          <text
            key={line}
            className="card-line"
            x={x + textLeft}
            y={top + titles.length * CARD.titleLine + CARD.line * (i + 0.5)}
            dominantBaseline="central"
          >
            {line}
          </text>
        ))}
      </g>
    </g>
  );
}
