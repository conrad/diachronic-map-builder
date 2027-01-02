import type { Place, PlaceRow } from '../core/index.ts';

interface Props {
  place: Place;
  /** The place's visible rows, as `placeRows` gives them. */
  rows: PlaceRow[];
  onSelect: (id: string | null) => void;
}

/** The names listed at a place, under their group headings. Each one opens its own panel. */
export function PlacePanel({ place, rows, onSelect }: Props) {
  // Ungrouped names come first, before any heading.
  const sections: { heading: PlaceRow | null; names: PlaceRow[] }[] = [{ heading: null, names: [] }];
  for (const row of rows) {
    if (row.kind === 'heading') sections.push({ heading: row, names: [] });
    else sections.at(-1)?.names.push(row);
  }
  return (
    <aside className="panel place-panel" aria-label={place.label} key={place.id}>
      <button type="button" className="close" aria-label="Close" onClick={() => onSelect(null)}>
        ×
      </button>
      <h2>{place.label}</h2>
      {sections.map(({ heading, names }) =>
        names.length ? (
          <section key={heading?.id ?? place.id}>
            {heading && <h3 style={{ color: heading.color }}>{heading.label}</h3>}
            <ul>
              {names.map((row) => (
                <li key={row.id}>
                  <button type="button" onClick={() => onSelect(row.id)}>
                    {row.marker === 'star' && (
                      <i className="star" role="img" aria-label="Event" style={{ color: row.color }}>
                        ★
                      </i>
                    )}
                    <i style={{ background: row.color }} aria-hidden="true" />
                    {row.label}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </aside>
  );
}
