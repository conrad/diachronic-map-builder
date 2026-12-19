import { formatSpan, type MapEdge, type MapPoint, type Media } from '../core/index.ts';
import { embedUrl } from './embed.ts';

interface Props {
  point: MapPoint;
  links: MapEdge[];
  points: MapPoint[];
  visibleIds: Set<string>;
  url: (path: string) => string;
  onSelect: (id: string | null) => void;
}

export function DetailPanel({ point, links, points, visibleIds, url, onSelect }: Props) {
  return (
    <aside className="panel" aria-label={point.label} key={point.id}>
      <button type="button" className="close" aria-label="Close" onClick={() => onSelect(null)}>
        ×
      </button>
      <p className="span">{formatSpan(point.start, point.end)}</p>
      <h2>{point.label}</h2>
      {point.description?.split(/\n\s*\n/).map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {point.media.map((item) => (
        <figure key={item.src}>
          <MediaItem item={item} url={url} />
          <Caption item={item} />
        </figure>
      ))}
      {links.length > 0 && (
        <section>
          <h3>Connections</h3>
          <ul>
            {links.map((edge) => {
              const outgoing = edge.from === point.id;
              const other = points.find((p) => p.id === (outgoing ? edge.to : edge.from));
              if (!other) return null;
              return (
                <li key={edge.id}>
                  <button type="button" disabled={!visibleIds.has(other.id)} onClick={() => onSelect(other.id)}>
                    {outgoing ? '→' : '←'} {other.label}
                  </button>
                  {edge.label && <span>{edge.label}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </aside>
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
