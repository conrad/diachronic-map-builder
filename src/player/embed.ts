/** The embeddable player for a YouTube or Vimeo page URL, or null for a direct video file. */
export function embedUrl(src: string): string | null {
  const youtube =
    /^https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(
      src,
    );
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}`;
  const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/.exec(src);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : null;
}
