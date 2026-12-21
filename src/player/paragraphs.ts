export interface Paragraph {
  kind: 'heading' | 'text';
  text: string;
}

/** Splits text on blank lines. A block that starts with "## " and has text after it is a heading. */
export function paragraphs(text: string): Paragraph[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .flatMap((block): Paragraph[] => {
      const [first, ...rest] = block.split('\n');
      const heading = /^##[^\S\n]+(\S.*)$/.exec(first ?? '')?.[1];
      if (!heading) return [{ kind: 'text', text: block }];
      const body = rest.join('\n').trim();
      return body
        ? [
            { kind: 'heading', text: heading.trim() },
            { kind: 'text', text: body },
          ]
        : [{ kind: 'heading', text: heading.trim() }];
    });
}
