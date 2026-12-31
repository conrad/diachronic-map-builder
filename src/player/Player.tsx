import type { CSSProperties } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  chapterAt,
  drawnScene,
  endOf,
  focusOf,
  formatTime,
  placeRows,
  sceneAt,
  sceneOfAll,
  startOf,
} from '../core/index.ts';
import { ChapterStrip } from './ChapterStrip.tsx';
import { DetailPanel } from './DetailPanel.tsx';
import { Inspector } from './Inspector.tsx';
import type { LoadedMap } from './loadMap.ts';
import { MapView } from './MapView.tsx';
import { PlacePanel } from './PlacePanel.tsx';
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
  const { time, playing, seek, setPlaying } = usePlayback(map, start, end);
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(location.search).get('select'));
  const [inspecting, setInspecting] = useState(false);
  // Everything at once, whatever the date. Playing or moving the date goes back to the timeline.
  const [seeingAll, setSeeingAll] = useState(
    () => map.clearAfter !== undefined && new URLSearchParams(location.search).has('all'),
  );

  // With a pace, sceneAt measures real-time animations in playing seconds, so they look the same however fast this
  // stretch plays. Time stands still during a chapter pause, so anything arriving at the chapter start animates once
  // the pause ends.
  const scene = useMemo(
    () => (seeingAll ? sceneOfAll(map) : sceneAt(map, time, playing ? map.timeline.yearsPerSecond : 0)),
    [map, time, playing, seeingAll],
  );
  // A point that has left the map takes its panel with it.
  const selected = scene.points.find(({ point }) => point.id === selectedId)?.point;
  const focus = useMemo(() => focusOf(map, scene, selected?.id ?? null), [map, scene, selected]);
  const shown = useMemo(() => drawnScene(scene, focus?.related), [scene, focus]);
  // A place opens the list of its names, and closes like a point once none of them is on the map.
  const placeList = useMemo(() => {
    const place = map.places.find((p) => p.id === selectedId);
    const rows = place && placeRows(map, new Set(shown.points.map(({ point }) => point.id))).get(place.id);
    return place && rows ? { place, rows } : null;
  }, [map, shown, selectedId]);

  const select = (id: string | null) => {
    setSelectedId(id);
    if (id) setPlaying(false);
  };

  const play = (next: boolean) => {
    if (next) setSeeingAll(false);
    setPlaying(next);
  };
  const seekTo = (to: number) => {
    setSeeingAll(false);
    seek(to);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      // Escape closes the panel from anywhere except the controls that use it themselves.
      if (event.key === 'Escape' && !target?.closest('input, audio, video')) setSelectedId(null);
      if (target?.closest('button, a, input, audio, video, [role=button]')) return;
      if (event.key === ' ') {
        event.preventDefault();
        if (!playing) setSeeingAll(false);
        setPlaying(!playing);
      }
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
          scene={shown}
          focus={focus}
          selectedId={selected?.id ?? placeList?.place.id ?? null}
          onSelect={select}
          inspector={inspecting ? <Inspector background={map.background} /> : null}
        />
        {selected && (
          <DetailPanel
            point={selected}
            dimmed={scene.points.find(({ point }) => point.id === selected.id)?.dimmed}
            links={[
              ...scene.edges.map((e) => e.edge).filter((edge) => edge.from === selected.id || edge.to === selected.id),
              // Focus edges are only in the scene while arriving, so add the ones the selection draws.
              ...(focus?.edges ?? []).filter((edge) => !scene.edges.some((e) => e.edge.id === edge.id)),
            ]}
            points={map.points}
            panel={map.panel}
            visibleIds={new Set(scene.points.map(({ point }) => point.id))}
            url={url}
            onSelect={select}
          />
        )}
        {placeList && <PlacePanel {...placeList} onSelect={select} />}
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
      {map.timeline.chapters.length > 0 && (
        <ChapterStrip chapters={map.timeline.chapters} current={chapterAt(map, time)} onSeek={seekTo} />
      )}
      <Timeline
        start={start}
        end={end}
        time={time}
        label={seeingAll ? 'All years' : formatTime(time, end - start)}
        playing={playing}
        marks={map.points.flatMap((point) =>
          point.parent ? [] : { id: point.id, time: startOf(point.start), color: point.color },
        )}
        chapters={map.timeline.chapters.map((chapter) => ({ id: chapter.id, time: startOf(chapter.start) }))}
        onSeek={seekTo}
        onPlayingChange={play}
        seeingAll={map.clearAfter === undefined ? undefined : seeingAll}
        onSeeingAllChange={(next) => {
          setPlaying(false);
          setSeeingAll(next);
        }}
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
