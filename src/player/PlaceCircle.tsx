import type { KeyboardEvent, MouseEvent } from 'react';
import { DEFAULT_COLOR, type Place, type Position } from '../core/index.ts';

/** Below this map width, places show as circles with counts instead of columns of names. */
export const COMPACT_WIDTH = 640;

/** A circle's area grows with the number of names it stands for. */
export const circleRadius = (count: number) => 8 + 4 * Math.sqrt(count);

/** The label's distance below the circle, and its font, which styles.css also sets. */
export const PLACE_LABEL = { offset: 9, size: 11, weight: 600 };

interface Props {
  place: Place;
  at: Position;
  count: number;
  opacity: number;
  /** Grows while one of the place's names is arriving, as the name itself would. */
  scale: number;
  selected: boolean;
  /** Whether to draw the selection ring: the place is selected, or a name listed in it is. */
  ringed: boolean;
  faded: boolean;
  onSelect: () => void;
}

/** A place on a narrow map: a circle with the number of names in it, which opens their list when tapped. */
export function PlaceCircle({ place, at, count, opacity, scale, selected, ringed, faded, onSelect }: Props) {
  const radius = circleRadius(count);
  const color = place.color ?? DEFAULT_COLOR;
  return (
    // biome-ignore lint/a11y/useSemanticElements: SVG has no button element.
    <g
      className={`place-circle${selected ? ' selected' : ''}${faded ? ' faded' : ''}`}
      data-id={place.id}
      transform={`translate(${at.join(' ')}) scale(${scale})`}
      opacity={opacity}
      role="button"
      tabIndex={0}
      aria-label={`${place.label}, ${count} ${count === 1 ? 'name' : 'names'}`}
      aria-pressed={selected}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        onSelect();
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect();
      }}
    >
      {ringed && <circle r={radius + 4} className="selection" stroke={color} />}
      <circle r={radius} fill={color} className="dot" />
      <text className="count" textAnchor="middle" dominantBaseline="central">
        {count}
      </text>
      <text className="place-label" y={radius + PLACE_LABEL.offset} textAnchor="middle" dominantBaseline="central">
        {place.label}
      </text>
    </g>
  );
}
