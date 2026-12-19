import { expect, it } from 'vitest';
import { embedUrl } from './embed.ts';

it('embeds video pages and leaves files alone', () => {
  const youtube = 'https://www.youtube-nocookie.com/embed/abcdefghijk';
  expect(embedUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(youtube);
  expect(embedUrl('https://www.youtube.com/watch?t=4&v=abcdefghijk')).toBe(youtube);
  expect(embedUrl('https://youtu.be/abcdefghijk?si=x')).toBe(youtube);
  expect(embedUrl('https://vimeo.com/12345')).toBe('https://player.vimeo.com/video/12345');
  expect(embedUrl('https://example.com/clip.webm')).toBeNull();
});
