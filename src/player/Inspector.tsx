import { type MouseEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Background, fromPixels, type Position, toPixels } from '../core/index.ts';

/** Development aid: click the map to collect positions in the form map.json and GeoJSON expect. */
export function Inspector({ background }: { background: Background }) {
  const [positions, setPositions] = useState<Position[]>([]);
  const digits = background.projection.type === 'image' ? 4 : 3;

  const add = (event: MouseEvent<SVGRectElement>) => {
    event.stopPropagation();
    const matrix = event.currentTarget.getScreenCTM()?.inverse();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    const [a, b] = fromPixels(background, [x, y]);
    setPositions([...positions, [Number(a.toFixed(digits)), Number(b.toFixed(digits))]]);
  };

  const last = positions.at(-1);
  const polygon = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...positions, positions[0]]] } },
    ],
  };
  const pixels = positions.map((position) => toPixels(background, position));
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: picking a spot on a picture needs a pointer. */}
      <rect width={background.width} height={background.height} className="inspector-surface" onClick={add} />
      <polygon points={pixels.map((p) => p.join(',')).join(' ')} className="inspector-shape" />
      {pixels.map((p) => (
        <path key={p.join()} d={`M${p.join(' ')}h0`} className="inspector-dot" />
      ))}
      {createPortal(
        <div className="inspector">
          <code>{last ? `[${last.join(', ')}]` : 'Click the map'}</code>
          <button type="button" disabled={!last} onClick={() => navigator.clipboard.writeText(JSON.stringify(last))}>
            Copy position
          </button>
          <button
            type="button"
            disabled={positions.length < 3}
            onClick={() => navigator.clipboard.writeText(JSON.stringify(polygon))}
          >
            Copy polygon ({positions.length})
          </button>
          <button type="button" disabled={!last} onClick={() => setPositions(positions.slice(0, -1))}>
            Undo
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
