import type { MapPoint, Position } from '../core/index.ts';
import { ellipsize, wrap } from './cardText.ts';
import type { PointVisual, Side } from './placeLayout.ts';

const CARD = { width: 225, minHeight: 70, image: 54, pad: 8, gap: 20, lift: 90, titleLine: 16, line: 15 };

interface CardProps {
  point: MapPoint;
  visual: PointVisual;
  anchor: Position;
  /** The side of the column the point is listed in, or undefined when it is a plain marker. */
  side: Side | undefined;
  image: string | null;
  /** The font family the card's text is drawn in. */
  sans: string;
}

/**
 * A card announcing an arrival. It grows from the point's anchor, beside the name or above the marker. The name
 * wraps to two lines and the rest is cut with an ellipsis, so nothing draws outside the card.
 */
export function Card({ point, visual, anchor, side, image, sans }: CardProps) {
  const { width, pad } = CARD;
  const textLeft = pad + (image ? CARD.image + pad : 0);
  const room = width - textLeft - pad;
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
            key={`title-${i}`}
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
            key={`line-${i}`}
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
