import { expect, it } from 'vitest';
import { paragraphs } from './paragraphs.ts';

it('turns ## blocks into headings', () => {
  expect(paragraphs('Intro\n\n## Early life\n\nBorn in Harlem.')).toEqual([
    { kind: 'text', text: 'Intro' },
    { kind: 'heading', text: 'Early life' },
    { kind: 'text', text: 'Born in Harlem.' },
  ]);
});

it('returns one text block when there are no headings', () => {
  expect(paragraphs('No headings')).toEqual([{ kind: 'text', text: 'No headings' }]);
});

it('treats an empty ## line as text', () => {
  expect(paragraphs('##')).toEqual([{ kind: 'text', text: '##' }]);
});
