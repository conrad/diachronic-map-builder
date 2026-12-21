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
    .map((block): Paragraph => {
      const heading = /^##\s+(\S.*)$/s.exec(block)?.[1];
      return heading ? { kind: 'heading', text: heading } : { kind: 'text', text: block };
    });
}
