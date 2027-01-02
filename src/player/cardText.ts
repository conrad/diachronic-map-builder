let canvas: CanvasRenderingContext2D | null = null;
/**
 * Widths already measured, by font and text. Cleared when a font finishes loading. It needs no size limit: only text
 * from cards that have been drawn and from place labels gets in, so each map has a finite set.
 */
const widths = new Map<string, number>();

/** Forgets every measured width, for when a font finishes loading. */
export function clearWidths(): void {
  widths.clear();
}

/** Width in pixels of text in the given font, measured rather than guessed from character counts. */
export function measure(text: string, font: string): number {
  const key = `${font}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    canvas ??= document.createElement('canvas').getContext('2d');
    if (!canvas) return text.length * 7;
    canvas.font = font;
    width = canvas.measureText(text).width;
    widths.set(key, width);
  }
  return width;
}

/** The text cut with an ellipsis until it fits. */
export function ellipsize(text: string, width: number, font: string): string {
  if (measure(text, font) <= width) return text;
  let end = text.length;
  while (end > 1 && measure(`${text.slice(0, end).trimEnd()}…`, font) > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

/** Breaks text into at most `maxLines` lines that fit, at spaces where it can. The last line gets any ellipsis. */
export function wrap(text: string, width: number, font: string, maxLines: number): string[] {
  const lines: string[] = [];
  let rest = text;
  while (lines.length < maxLines - 1 && measure(rest, font) > width) {
    const words = rest.split(' ');
    let line = words[0] as string;
    let used = 1;
    while (used < words.length && measure(`${line} ${words[used]}`, font) <= width) line += ` ${words[used++]}`;
    if (measure(line, font) > width) break;
    lines.push(line);
    rest = words.slice(used).join(' ');
  }
  lines.push(ellipsize(rest, width, font));
  return lines;
}
