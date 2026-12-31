/** Opacity multiplier for what a selection does not bring forward, and for leader lines of unrelated rows. */
export const FADE = 0.22;
/** Points that have gone quiet. Multiplies with FADE while something else is selected. */
export const DIM = 0.45;

export function emphasis(faded: boolean, dimmed: boolean): number {
  return (faded ? FADE : 1) * (dimmed ? DIM : 1);
}
