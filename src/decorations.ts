import * as vscode from "vscode";
import {
  CamouflageCategory,
  computeCamouflageTokens,
} from "./camoTokens";
import { computeTypeSpaceRanges } from "./typeRanges";
import type { SourceRange } from "./typeRanges";
import {
  applyIntensity,
  applyTint,
  colorWithAlpha,
  normalizeHex,
} from "./colorUtils";

export const SECTION = "typescript.typeSpaceHighlight";

/** Skip pathologically large files (generated bundles, etc.). */
export const MAX_DOCUMENT_CHARS = 1_000_000;

/** Subtle defaults used when the user has not configured a color. */
const AUTO_DARK = "#3d4160";
const AUTO_LIGHT = "#e2e4f4";

function firstValidColor(...candidates: string[]): string | undefined {
  for (const c of candidates) {
    const n = normalizeHex(c);
    if (n) return n;
  }
  return undefined;
}

export function isLightTheme(): boolean {
  const kind = vscode.window.activeColorTheme.kind;
  return (
    kind === vscode.ColorThemeKind.Light ||
    kind === vscode.ColorThemeKind.HighContrastLight
  );
}

/** Resolved hex colors + tint after settings + theme-kind resolution. */
function resolveColors(): { dark: string; light: string; tint?: string } {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const custom = cfg.get<string>("background", "");
  const customLight = cfg.get<string>("backgroundLight", "");
  const tint = firstValidColor(cfg.get<string>("tint", ""));
  const result: { dark: string; light: string; tint?: string } = {
    dark: firstValidColor(custom) ?? AUTO_DARK,
    light: firstValidColor(customLight, custom) ?? AUTO_LIGHT,
  };
  if (tint) result.tint = tint;
  return result;
}

/** Intensity percentage (0-100) clamped to a valid range. */
function intensityPercent(): number {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const v = cfg.get<number>("intensity", 100);
  return Math.min(100, Math.max(0, v));
}

const CAMO_CATEGORIES: CamouflageCategory[] = [
  "type",
  "keyword",
  "punctuation",
  "literal",
];

/**
 * Fallback base colors per theme kind, approximating the default Dark+/Light+
 * syntax palettes. Users can override each via `camouflage*Color` settings —
 * needed for custom themes or personal semantic-token colors.
 */
const CAMO_DEFAULTS: Record<
  "dark" | "light",
  Record<CamouflageCategory, string>
> = {
  dark: {
    type: "#4ec9b0",
    keyword: "#569cd6",
    punctuation: "#d4d4d4",
    literal: "#ce9178",
  },
  light: {
    type: "#267f99",
    keyword: "#0000ff",
    punctuation: "#1a1a1a",
    literal: "#a31515",
  },
};

function settingKey(cat: CamouflageCategory): string {
  return `camouflage${cat[0]!.toUpperCase()}${cat.slice(1)}Color`;
}

/** Base color per category: user setting wins, else per-kind default. */
function resolveCamouflageColors(
  isLight: boolean,
): Record<CamouflageCategory, string> {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const kind = isLight ? "light" : "dark";
  const out = {} as Record<CamouflageCategory, string>;
  for (const cat of CAMO_CATEGORIES) {
    out[cat] =
      normalizeHex(cfg.get<string>(settingKey(cat), "")) ??
      CAMO_DEFAULTS[kind][cat];
  }
  return out;
}

export function isHighlightableDocument(doc: vscode.TextDocument): boolean {
  const lang =
    doc.languageId === "typescript" || doc.languageId === "typescriptreact";
  if (!lang) return false;
  const fn = doc.fileName.toLowerCase();
  // .ts / .tsx (including .d.ts); .mts/.cts intentionally excluded for v1.
  if (fn.endsWith(".ts") || fn.endsWith(".tsx")) return true;
  // Untitled or extensionless TypeScript documents.
  return !/\.[a-z0-9]+$/.test(fn);
}

let typeCache:
  | {
      key: string;
      types: Map<string, vscode.TextEditorDecorationType>;
    }
  | undefined;

/** Camouflage percentage (0-100), clamped. 0 disables camouflage. */
export function camouflagePercent(): number {
  const v = vscode.workspace
    .getConfiguration(SECTION)
    .get<number>("camouflage", 0);
  return Math.min(100, Math.max(0, v));
}

/**
 * Lazily (re)build the decoration types for the current settings.
 * Returns a map of decoration key -> type: `"bg"` for the normal highlight,
 * or one key per camouflage category when camouflage > 0.
 *
 * Camouflage interpolates each token category's configured base color
 * toward the editor background via alpha — 0% keeps the full colors, 100%
 * is fully transparent — and fades the background tint the same way, so
 * at 100% only the plain editor background remains.
 */
export function ensureDecorationTypes(isLight: boolean): {
  key: string;
  type: vscode.TextEditorDecorationType;
}[] {
  const { dark, light: lightBase, tint } = resolveColors();
  const camo = camouflagePercent();
  const intensity = intensityPercent();
  const catColors = resolveCamouflageColors(isLight);
  const key = JSON.stringify({
    dark,
    lightBase,
    tint,
    camo,
    intensity,
    catColors,
    isLight,
  });
  if (typeCache?.key === key) {
    return [...typeCache.types.entries()].map(([k, type]) => ({
      key: k,
      type,
    }));
  }
  typeCache?.types.forEach((t) => t.dispose());

  const types = new Map<string, vscode.TextEditorDecorationType>();
  const base = isLight ? lightBase : dark;
  const fadedBg = applyIntensity(
    applyTint(base, tint),
    (intensity * (100 - camo)) / 100,
  );
  if (camo <= 0) {
    types.set(
      "bg",
      vscode.window.createTextEditorDecorationType({
        backgroundColor: fadedBg,
      }),
    );
  } else {
    const alpha = (100 - camo) / 100;
    for (const cat of CAMO_CATEGORIES) {
      types.set(
        cat,
        vscode.window.createTextEditorDecorationType({
          color: colorWithAlpha(catColors[cat], alpha),
          backgroundColor: fadedBg,
        }),
      );
    }
  }
  typeCache = { key, types };
  return [...types.entries()].map(([k, type]) => ({ key: k, type }));
}

export function resetDecorationTypes(): void {
  typeCache?.types.forEach((t) => t.dispose());
  typeCache = undefined;
}

/**
 * Compute the type-space ranges grouped by decoration key: `"bg"` for normal
 * mode, or one key per camouflage category when camouflage is active. Pure with
 * respect to colors/percentages — those only affect decoration types.
 */
export function computeGroupedRanges(
  text: string,
  fileName: string,
  camo: boolean,
): Map<string, SourceRange[]> {
  const byKey = new Map<string, SourceRange[]>();
  if (!camo) {
    byKey.set("bg", computeTypeSpaceRanges(text, fileName));
    return byKey;
  }
  for (const tok of computeCamouflageTokens(text, fileName)) {
    const list = byKey.get(tok.category) ?? [];
    list.push(tok);
    byKey.set(tok.category, list);
  }
  return byKey;
}

/**
 * Convert cached source ranges to `vscode.Range`s and apply them to the
 * editor. Every cached decoration type is set — used ones get their ranges,
 * the rest are cleared so theme/config switches leave no stale decorations.
 */
export function renderToEditor(
  editor: vscode.TextEditor,
  grouped: Map<string, SourceRange[]>,
  decoTypes: { key: string; type: vscode.TextEditorDecorationType }[],
): void {
  const doc = editor.document;
  const byKey = new Map<string, vscode.Range[]>();
  for (const [key, ranges] of grouped) {
    if (ranges.length === 0) continue;
    const list: vscode.Range[] = [];
    for (const r of ranges) {
      list.push(new vscode.Range(doc.positionAt(r.start), doc.positionAt(r.end)));
    }
    byKey.set(key, list);
  }
  for (const { key, type } of decoTypes) {
    editor.setDecorations(type, byKey.get(key) ?? []);
  }
}
