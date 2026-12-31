interface Props {
  start: number;
  end: number;
  time: number;
  label: string;
  playing: boolean;
  marks: { id: string; time: number; color: string }[];
  /** Axis positions of chapter starts, drawn as taller ticks. */
  chapters?: { id: string; time: number }[];
  onSeek: (time: number) => void;
  onPlayingChange: (playing: boolean) => void;
  /** Whether everything shows at once. Undefined on maps where nothing is cleared, which need no button for it. */
  seeingAll?: boolean;
  onSeeingAllChange: (seeingAll: boolean) => void;
}

export function Timeline({
  start,
  end,
  time,
  label,
  playing,
  marks,
  chapters = [],
  onSeek,
  onPlayingChange,
  seeingAll,
  onSeeingAllChange,
}: Props) {
  const span = end - start;
  return (
    <footer className="timeline">
      <button
        type="button"
        className="play"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={() => onPlayingChange(!playing)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d={playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M5 2.5L17 10L5 17.5Z'} />
        </svg>
      </button>
      <output className="date">{label}</output>
      <div className="track">
        <div className="marks" aria-hidden="true">
          {marks
            .filter((mark) => mark.time >= start && mark.time <= end)
            .map((mark) => (
              <i key={mark.id} style={{ left: `${((mark.time - start) / span) * 100}%`, background: mark.color }} />
            ))}
          {chapters
            .filter((chapter) => chapter.time >= start && chapter.time <= end)
            .map((chapter) => (
              <i
                key={chapter.id}
                className="chapter-tick"
                style={{ left: `${((chapter.time - start) / span) * 100}%` }}
              />
            ))}
        </div>
        <input
          type="range"
          aria-label="Date"
          aria-valuetext={label}
          min={start}
          max={end}
          step={span / 2000}
          value={time}
          onChange={(event) => {
            onPlayingChange(false);
            onSeek(event.target.valueAsNumber);
          }}
        />
      </div>
      {seeingAll !== undefined && (
        <button
          type="button"
          className="see-all"
          aria-pressed={seeingAll}
          onClick={() => onSeeingAllChange(!seeingAll)}
        >
          See all
        </button>
      )}
    </footer>
  );
}
