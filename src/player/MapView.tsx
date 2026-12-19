import { type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { edgeGeometry, formatSpan, type MapPoint, type Position, type Scene, toPixels } from '../core/index.ts';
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
        {scene.points.map(({ point, visual }) => (
          <Marker
            key={point.id}
            point={point}
            at={positions.get(point.id) as Position}
            visual={visual}
            thumbnail={thumbnailOf(point, url)}
            selected={point.id === selectedId}
            onSelect={() => onSelect(point.id)}
          />
        ))}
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

const radiusOf = (point: MapPoint) => (point.media.some((item) => item.type === 'image') ? 17 : 7);

function thumbnailOf(point: MapPoint, url: LoadedMap['url']): string | null {
  const image = point.media.find((item) => item.type === 'image');
  return image ? url(image.src) : null;
}

interface MarkerProps {
  point: MapPoint;
  at: Position;
  visual: Scene['points'][number]['visual'];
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
    // biome-ignore lint/a11y/useSemanticElements: SVG has no button element.
    <g
      className={`marker ambient-${point.ambient}`}
      data-id={point.id}
      transform={`translate(${at.join(' ')}) scale(${visual.scale})`}
      opacity={visual.opacity}
      role="button"
      tabIndex={0}
      aria-label={`${point.label}, ${formatSpan(point.start, point.end)}`}
      aria-pressed={selected}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect();
      }}
    >
      <circle className="pulse" r={radius} fill={point.color} />
      {selected && <circle r={radius + 5} className="selection" stroke={point.color} />}
      <circle r={radius} fill={point.color} className="dot" />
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
