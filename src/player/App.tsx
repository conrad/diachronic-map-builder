import { useEffect, useState } from 'react';
import { InvalidMapError, type LoadedMap, loadMap, mapNames } from './loadMap.ts';
import { Player } from './Player.tsx';

const requested = new URLSearchParams(location.search).get('map');
const name = requested ?? (mapNames.length === 1 ? mapNames[0] : undefined);

export function App() {
  const [loaded, setLoaded] = useState<LoadedMap | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!name || !mapNames.includes(name)) return;
    loadMap(name).then((result) => {
      document.title = result.map.title;
      setLoaded(result);
    }, setError);
  }, []);

  if (error) {
    return (
      <main className="notice" data-error>
        <h1>This map can’t be shown</h1>
        <p>{error.message}</p>
        {error instanceof InvalidMapError && (
          <ul>
            {error.issues.map((issue) => (
              <li key={issue.path + issue.message}>
                <code>{issue.path}</code> {issue.message}
              </li>
            ))}
          </ul>
        )}
      </main>
    );
  }
  if (loaded) return <Player {...loaded} />;
  if (name && mapNames.includes(name)) return null;
  return (
    <main className="notice">
      <h1>Maps</h1>
      {name && <p>There is no map called “{name}”.</p>}
      <ul>
        {mapNames.map((each) => (
          <li key={each}>
            <a href={`?map=${each}`}>{each}</a>
          </li>
        ))}
      </ul>
    </main>
  );
}
