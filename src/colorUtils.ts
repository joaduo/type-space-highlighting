/**
 * Pure color helpers for the highlight — no vscode imports, unit-testable.
 * All hex colors are `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`.
 */

const HEX_RE = /^#?(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Validate and normalize a hex color to `#rrggbb` or `#rrggbbaa`. */
export function normalizeHex(input: string): string | undefined {
  const raw = input.trim();
  if (!HEX_RE.test(raw)) return undefined;
  let hex = raw.replace(/^#/, "");
  if (hex.length === 3 || hex.length === 4) {
    hex = [...hex].map((c) => c + c).join("");
  }
  return `#${hex}`;
}

interface Rgba {
  r: number; // 0-255
  g: number;
  b: number;
  a: number; // 0-1
}

function hexToRgba(hex: string): Rgba {
  const h = hex.replace(/^#/, "");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return {
    r: n(0),
    g: n(2),
    b: n(4),
    a: h.length === 8 ? n(6) / 255 : 1,
  };
}

function rgbaToHex({ r, g, b, a }: Rgba): string {
  const h = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, "0");
  const alpha = Math.round(Math.min(1, Math.max(0, a)) * 255);
  return `#${h(r)}${h(g)}${h(b)}${alpha.toString(16).padStart(2, "0")}`;
}

interface Hsl {
  h: number; // 0-360
  s: number; // 0-1
  l: number; // 0-1
}

function rgbToHsl({ r, g, b }: Rgba): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h, s, l };
}

function hslToRgb({ h, s, l }: Hsl): { r: number; g: number; b: number } {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: Math.round(f(hn + 1 / 3) * 255),
    g: Math.round(f(hn) * 255),
    b: Math.round(f(hn - 1 / 3) * 255),
  };
}

/**
 * Recolor `base` toward `tint`'s hue while keeping the base lightness, so
 * the highlight stays subtle. The tint saturation is scaled by the base
 * saturation (with a small floor so tint still works on gray bases).
 * An achromatic tint (black/white/gray — saturation 0) is a no-op, which
 * is why "black = no tint".
 */
export function applyTint(base: string, tint: string | undefined): string {
  const b = normalizeHex(base);
  if (!b) return base;
  const br = hexToRgba(b);
  const t = tint ? normalizeHex(tint) : undefined;
  if (!t) return rgbaToHex(br);
  const tr = hexToRgba(t);
  const bh = rgbToHsl(br);
  const th = rgbToHsl(tr);
  if (th.s === 0) return rgbaToHex(br);
  const s = th.s * Math.max(bh.s, 0.2);
  const rgb = hslToRgb({ h: th.h, s, l: bh.l });
  return rgbaToHex({ ...rgb, a: br.a });
}

/** Scale a color's alpha by `percent` (0-100), clamped. */
export function applyIntensity(hex: string, percent: number): string {
  const c = normalizeHex(hex);
  if (!c) return hex;
  const rgba = hexToRgba(c);
  const p = Math.min(100, Math.max(0, percent)) / 100;
  return rgbaToHex({ ...rgba, a: rgba.a * p });
}

/** Neutral grays standing in for "dimmed text" per theme kind. */
const CAMO_RGB = {
  dark: [204, 204, 204],
  light: [68, 68, 68],
} as const;

/**
 * Foreground color that fades type-space text toward the editor background.
 * `percent` is the camouflage amount (0-100): alpha is (100-percent)/100,
 * so 0 keeps full-strength neutral text and 100 is fully transparent.
 */
export function camouflageTextColor(
  kind: "dark" | "light",
  percent: number,
): string {
  const p = Math.min(100, Math.max(0, percent)) / 100;
  const [r, g, b] = CAMO_RGB[kind];
  return `rgba(${r}, ${g}, ${b}, ${(1 - p).toFixed(3)})`;
}
