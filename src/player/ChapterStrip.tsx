import { type Chapter, startOf } from '../core/index.ts';

interface Props {
  chapters: Chapter[];
  current: Chapter | null;
  onSeek: (time: number) => void;
}

/** The current chapter's title and text, with buttons that jump between chapter starts. */
export function ChapterStrip({ chapters, current, onSeek }: Props) {
  const index = current ? chapters.indexOf(current) : -1;
  const previous = index > 0 ? chapters[index - 1] : undefined;
  const next = chapters[index + 1];
  return (
    <section className="chapters" aria-label="Chapter">
      <button
        type="button"
        aria-label="Previous chapter"
        disabled={!previous}
        onClick={() => previous && onSeek(startOf(previous.start))}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M13 4L7 10L13 16" />
        </svg>
      </button>
      <div className="chapter-text" aria-live="polite">
        {current && (
          <>
            <h2>{current.title}</h2>
            <p>{current.text}</p>
          </>
        )}
      </div>
      <button
        type="button"
        aria-label="Next chapter"
        disabled={!next}
        onClick={() => next && onSeek(startOf(next.start))}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 4L13 10L7 16" />
        </svg>
      </button>
    </section>
  );
}
