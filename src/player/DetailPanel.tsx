import {
  type DiachronicMap,
  formatDate,
  formatSpan,
  type MapEdge,
  type MapPoint,
  type Media,
  startOf,
} from '../core/index.ts';
import { embedUrl } from './embed.ts';
import { paragraphs } from './paragraphs.ts';

interface Props {
  point: MapPoint;
  dimmed?: boolean;
  links: MapEdge[];
  points: MapPoint[];
  panel?: DiachronicMap['panel'];
  visibleIds: Set<string>;
  url: (path: string) => string;
  onSelect: (id: string | null) => void;
}

interface ListProps {
  point: MapPoint;
  points: MapPoint[];
  visibleIds: Set<string>;
  onSelect: Props['onSelect'];
}

function ConnectionList({
  heading,
  edges,
  arrows,
  point,
  points,
  visibleIds,
  onSelect,
}: ListProps & { heading: string; edges: MapEdge[]; arrows?: boolean }) {
  if (edges.length === 0) return null;
  return (
    <section>
      <h3>{heading}</h3>
      <ul>
        {edges.map((edge) => {
          const outgoing = edge.from === point.id;
          const other = points.find((p) => p.id === (outgoing ? edge.to : edge.from));
          if (!other) return null;
          return (
            <li key={edge.id}>
              <button type="button" disabled={!visibleIds.has(other.id)} onClick={() => onSelect(other.id)}>
                {arrows ? `${outgoing ? '→' : '←'} ` : ''}
                {other.label}
              </button>
              {edge.label && <span>{edge.label}</span>}
              {edge.description && <span className="detail">{edge.description}</span>}
              {edge.source && (
                <span className="detail">
                  {edge.source.startsWith('https://') ? <a href={edge.source}>Source</a> : edge.source}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DetailPanel({ point, dimmed, links, points, panel, visibleIds, url, onSelect }: Props) {
  const shared = { point, points, visibleIds, onSelect };
  return (
    <aside className="panel" aria-label={point.label} key={point.id}>
      <button type="button" className="close" aria-label="Close" onClick={() => onSelect(null)}>
        ×
      </button>
      <p className="span">{formatSpan(point.start, point.end)}</p>
      {dimmed && point.dim && (
        <p className="span">
          Less active since {formatDate(point.dim.from)}: {point.dim.reason}
        </p>
      )}
      <h2>{point.label}</h2>
      {paragraphs(point.description ?? '').map((block) =>
        block.kind === 'heading' ? <h3 key={block.text}>{block.text}</h3> : <p key={block.text}>{block.text}</p>,
      )}
      {point.media.map((item) => (
        <figure key={item.src}>
          <MediaItem item={item} url={url} />
          <Caption item={item} />
        </figure>
      ))}
      {links.length > 0 &&
        (panel?.incoming || panel?.outgoing ? (
          <>
            <ConnectionList
              heading={panel.incoming ?? 'Connections'}
              edges={links.filter((edge) => edge.to === point.id)}
              {...shared}
            />
            <ConnectionList
              heading={panel.outgoing ?? 'Connections'}
              edges={links.filter((edge) => edge.from === point.id && edge.to !== point.id)}
              {...shared}
            />
          </>
        ) : (
          <ConnectionList heading="Connections" edges={links} arrows {...shared} />
        ))}
      <MilestoneList heading={panel?.milestones ?? 'Milestones'} point={point} points={points} />
    </aside>
  );
}

/** Every milestone of the point in date order, whether or not it is on the map yet. */
function MilestoneList({ heading, point, points }: { heading: string; point: MapPoint; points: MapPoint[] }) {
  const milestones = points.filter((p) => p.parent === point.id).sort((a, b) => startOf(a.start) - startOf(b.start));
  if (milestones.length === 0) return null;
  return (
    <section className="milestones">
      <h3>{heading}</h3>
      <ul>
        {milestones.map((milestone) => (
          <li key={milestone.id}>
            <span className="when">{formatDate(milestone.start)}</span>
            <span>{milestone.label}</span>
            {milestone.description && <span className="detail">{milestone.description}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MediaItem({ item, url }: { item: Media; url: Props['url'] }) {
  const src = url(item.src);
  if (item.type === 'image') return <img src={src} alt={item.alt ?? item.caption ?? ''} />;
  // biome-ignore lint/a11y/useMediaCaption: the format has no caption tracks.
  if (item.type === 'audio') return <audio src={src} controls preload="metadata" />;
  const embed = embedUrl(src);
  if (embed)
    return <iframe src={embed} title={item.caption ?? 'Video'} allow="fullscreen; picture-in-picture" loading="lazy" />;
  // biome-ignore lint/a11y/useMediaCaption: the format has no caption tracks.
  return <video src={src} controls preload="metadata" />;
}

function Caption({ item }: { item: Media }) {
  const { caption, credit, license, source } = item;
  if (!caption && !credit && !license && !source) return null;
  const attribution = [credit, license].filter(Boolean).join(', ') || (source && 'Source');
  return (
    <figcaption>
      {caption}
      {attribution && (
        <small>
          {source?.startsWith('https://') ? (
            <a href={source}>{attribution}</a>
          ) : (
            [attribution, source].filter(Boolean).join('. ')
          )}
        </small>
      )}
    </figcaption>
  );
}
