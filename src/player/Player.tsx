import type { CSSProperties } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { endOf, formatTime, sceneAt, startOf } from '../core/index.ts';
import { DetailPanel } from './DetailPanel.tsx';
import { Inspector } from './Inspector.tsx';
import type { LoadedMap } from './loadMap.ts';
import { MapView } from './MapView.tsx';
import { Timeline } from './Timeline.tsx';
import { usePlayback } from './usePlayback.ts';

const themeVariables = {
  page: '--paper',
  ink: '--ink',
  muted: '--muted',
  rule: '--rule',
  accent: '--accent',
  stage: '--stage',
  panel: '--panel',
} as const;

function themeStyle(theme: LoadedMap['map']['theme']): CSSProperties | undefined {
  if (!theme) return undefined;
  const style: Record<string, string> = {};
  for (const [key, variable] of Object.entries(themeVariables)) {
    const value = theme.colors?.[key as keyof typeof themeVariables];
    if (value) style[variable] = value;
  }
  if (theme.fonts?.body) style['--sans'] = theme.fonts.body;
  if (theme.fonts?.display) style['--serif'] = theme.fonts.display;
  return style as CSSProperties;
}

function fontFaces({ map, url }: LoadedMap): string {
  return (map.theme?.fontFiles ?? [])
    .map(
      (font) =>
        `@font-face { font-family: ${JSON.stringify(font.family)}; src: url(${JSON.stringify(url(font.src))}); font-weight: ${font.weight ?? 'normal'}; font-style: ${font.style ?? 'normal'}; }`,
    )
    .join('\n');
}

export function Player(loaded: LoadedMap) {
  const { map, url } = loaded;
  const start = startOf(map.timeline.start);
  const end = endOf(map.timeline.end);
  const { time, playing, seek, setPlaying } = usePlayback(start, end, map.timeline.yearsPerSecond);
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(location.search).get('select'));
  const [inspecting, setInspecting] = useState(false);

  const scene = useMemo(() => sceneAt(map, time, playing ? map.timeline.yearsPerSecond : 0), [map, time, playing]);
  // A point that has left the map takes its panel with it.
  const selected = scene.points.find(({ point }) => point.id === selectedId)?.point;

  const select = (id: string | null) => {
    setSelectedId(id);
    if (id) setPlaying(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('button, a, input, audio, video, [role=button]'))
        return;
      if (event.key === ' ') {
        event.preventDefault();
        setPlaying(!playing);
      }
      if (event.key === 'Escape') setSelectedId(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [playing, setPlaying]);

  return (
    <div className="player" style={themeStyle(map.theme)}>
      {map.theme?.fontFiles?.length ? <style>{fontFaces(loaded)}</style> : null}
      <header className="title">
        <h1>{map.title}</h1>
        {map.description && <p>{map.description}</p>}
      </header>
      <div className="stage">
        <MapView
          {...loaded}
          scene={scene}
          selectedId={selected?.id ?? null}
          onSelect={select}
          inspector={inspecting ? <Inspector background={map.background} /> : null}
        />
        {selected && (
          <DetailPanel
            point={selected}
            links={scene.edges
              .filter(({ edge }) => edge.from === selected.id || edge.to === selected.id)
              .map((e) => e.edge)}
            points={map.points}
            panel={map.panel}
            visibleIds={new Set(scene.points.map(({ point }) => point.id))}
            url={url}
            onSelect={select}
          />
        )}
        <Legend scene={scene} />
        {import.meta.env.DEV && (
          <button
            type="button"
            className="inspect-toggle"
            aria-pressed={inspecting}
            onClick={() => setInspecting(!inspecting)}
          >
            Inspect coordinates
          </button>
        )}
        {map.background.credit && <small className="map-credit">{map.background.credit}</small>}
      </div>
      <Timeline
        start={start}
        end={end}
        time={time}
        label={formatTime(time, end - start)}
        playing={playing}
        marks={map.points.map((point) => ({ id: point.id, time: startOf(point.start), color: point.color }))}
        onSeek={seek}
        onPlayingChange={setPlaying}
      />
    </div>
  );
}

function Legend({ scene }: { scene: ReturnType<typeof sceneAt> }) {
  if (!scene.territories.length) return null;
  return (
    <ul className="legend">
      {scene.territories.map(({ territory, layers }) => (
        <li key={territory.id}>
          <span style={{ background: layers.at(-1)?.color }} />
          {territory.label}
        </li>
      ))}
    </ul>
  );
}
