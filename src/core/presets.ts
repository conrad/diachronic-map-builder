/**
 * Animation presets. Each maps progress (0 = absent, 1 = fully present) to visual channels.
 * To add one, add an entry here: the schema, validator and scene pick it up from these objects.
 * Run `pnpm schema` afterwards to refresh map.schema.json.
 */
export interface PointVisual {
  opacity: number;
  scale: number;
}

export interface EdgeVisual {
  opacity: number;
  /** Fraction of the line drawn, starting from the `from` point. */
  drawn: number;
}

export const pointPresets = {
  none: () => ({ opacity: 1, scale: 1 }),
  fade: (p) => ({ opacity: p, scale: 1 }),
  // Grows to 1.25x at 70% progress, then settles.
  pop: (p) => ({ opacity: Math.min(1, p * 2), scale: p < 0.7 ? (p / 0.7) * 1.25 : 1.25 - ((p - 0.7) / 0.3) * 0.25 }),
} satisfies Record<string, (p: number) => PointVisual>;

export const edgePresets = {
  none: () => ({ opacity: 1, drawn: 1 }),
  fade: (p) => ({ opacity: p, drawn: 1 }),
  draw: (p) => ({ opacity: 1, drawn: p }),
} satisfies Record<string, (p: number) => EdgeVisual>;

export const easings = {
  linear: (p) => p,
  'ease-in': (p) => p * p,
  'ease-out': (p) => 1 - (1 - p) ** 2,
  'ease-in-out': (p) => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2),
} satisfies Record<string, (p: number) => number>;

export const keysOf = <T extends object>(object: T) => Object.keys(object) as [keyof T & string];
