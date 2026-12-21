import { useCallback, useEffect, useRef, useState } from 'react';
import { type DiachronicMap, type PlaybackState, step } from '../core/index.ts';

/**
 * The current axis position, kept in the `t` URL parameter whenever it is at rest. Playback follows the map's pace
 * and pauses at chapter starts; seeking cancels a pause.
 */
export function usePlayback(map: DiachronicMap, start: number, end: number) {
  // The very end belongs to the following year, so stop just short of it.
  const last = end - 1e-6;
  const clamp = (value: number) => Math.min(last, Math.max(start, value));
  const [time, setTime] = useState(() => {
    const t = new URLSearchParams(location.search).get('t');
    return t !== null && Number.isFinite(Number(t)) ? clamp(Number(t)) : start;
  });
  const [playing, setPlayingState] = useState(false);
  const stateRef = useRef<PlaybackState>({ time, pauseLeft: 0 });

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A background tab delivers no frames; resume from where it stopped rather than leaping ahead.
      const elapsed = Math.min(0.1, Math.max(0, now - previous) / 1000);
      previous = now;
      const next = step(map, stateRef.current, elapsed, last);
      stateRef.current = next;
      setTime(next.time);
      if (next.time >= last && next.pauseLeft === 0) setPlayingState(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, last, map]);

  useEffect(() => {
    if (playing) return;
    // Browsers limit how often the URL may change, so wait for scrubbing to pause.
    const timer = setTimeout(() => {
      const address = new URL(location.href);
      address.searchParams.set('t', time.toFixed(3));
      history.replaceState(null, '', address);
    }, 250);
    return () => clearTimeout(timer);
  }, [time, playing]);

  const setPlaying = useCallback(
    (next: boolean) => {
      if (next && stateRef.current.time >= last) {
        stateRef.current = { time: start, pauseLeft: 0 };
        setTime(start);
      }
      setPlayingState(next);
    },
    [start, last],
  );
  const seek = (value: number) => {
    const t = clamp(value);
    stateRef.current = { time: t, pauseLeft: 0 };
    setTime(t);
  };
  return { time, playing, seek, setPlaying };
}
