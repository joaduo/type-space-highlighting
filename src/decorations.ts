import * as vscode from "vscode";
import { computeTypeSpaceRanges } from "./typeRanges";

export const SECTION = "typescript.typeSpaceHighlight";

/** Skip pathologically large files (generated bundles, etc.). */
const MAX_DOCUMENT_CHARS = 1_000_000;

/** Subtle defaults used when the user has not configured a color. */
const AUTO_DARK = "#3d4160";
const AUTO_LIGHT = "#e2e4f4";

const HEX_RE = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function parseColor(input: string): vscode.Color | undefined {
  const raw = input.trim();
  if (!HEX_RE.test(raw)) return undefined;
  const hex = raw.replace(/^#/, "");
  const full =
    hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return new vscode.Color(n(0), n(2), n(4), full.length === 8 ? n(6) : 1);
}

function firstValidColor(...candidates: string[]): string | undefined {
  for (const c of candidates) {
    if (c.trim() && parseColor(c)) return c.trim();
  }
  return undefined;
}

function isLightTheme(): boolean {
  const kind = vscode.window.activeColorTheme.kind;
  return (
    kind === vscode.ColorThemeKind.Light ||
    kind === vscode.ColorThemeKind.HighContrastLight
  );
}

/** Hex strings actually used, after settings + theme-kind resolution. */
function colorStrings(): { dark: string; light: string } {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const custom = cfg.get<string>("background", "");
  const customLight = cfg.get<string>("backgroundLight", "");
  return {
    dark: firstValidColor(custom) ?? AUTO_DARK,
    light: firstValidColor(customLight, custom) ?? AUTO_LIGHT,
  };
}

/** Intensity percentage (0-100) clamped to a valid range. */
function intensityPercent(): number {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const v = cfg.get<number>("intensity", 100);
  return Math.min(100, Math.max(0, v));
}

/**
 * Scale a parsed color's alpha by the configured intensity and serialize it
 * back to `#rrggbbaa`, which `backgroundColor` accepts.
 */
function withIntensity(color: vscode.Color, percent: number): string {
  const a = Math.min(1, Math.max(0, color.alpha * (percent / 100)));
  const h = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${h(color.red)}${h(color.green)}${h(color.blue)}${h(a)}`;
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

let types:
  | {
      dark: vscode.TextEditorDecorationType;
      light: vscode.TextEditorDecorationType;
    }
  | undefined;
let typesKey = "";

function ensureDecorationTypes(): {
  dark: vscode.TextEditorDecorationType;
  light: vscode.TextEditorDecorationType;
} {
  const { dark, light } = colorStrings();
  const percent = intensityPercent();
  const key = `${dark}|${light}|${percent}`;
  if (types && typesKey === key) return types;
  types?.dark.dispose();
  types?.light.dispose();
  types = {
    dark: vscode.window.createTextEditorDecorationType({
      backgroundColor: withIntensity(parseColor(dark)!, percent),
    }),
    light: vscode.window.createTextEditorDecorationType({
      backgroundColor: withIntensity(parseColor(light)!, percent),
    }),
  };
  typesKey = key;
  return types;
}

export function resetDecorationTypes(): void {
  types?.dark.dispose();
  types?.light.dispose();
  types = undefined;
  typesKey = "";
}

export function applyToEditor(editor: vscode.TextEditor): void {
  const t = ensureDecorationTypes();
  const light = isLightTheme();
  const active = light ? t.light : t.dark;
  const inactive = light ? t.dark : t.light;

  const doc = editor.document;
  const cfg = vscode.workspace.getConfiguration(SECTION);
  let ranges: vscode.Range[] = [];

  if (
    cfg.get<boolean>("enabled", true) &&
    isHighlightableDocument(doc)
  ) {
    const text = doc.getText();
    if (text.length <= MAX_DOCUMENT_CHARS) {
      ranges = computeTypeSpaceRanges(text, doc.fileName).map(
        (r) => new vscode.Range(doc.positionAt(r.start), doc.positionAt(r.end)),
      );
    }
  }

  // Always clear the inactive type so theme switches leave no stale tint.
  editor.setDecorations(active, ranges);
  editor.setDecorations(inactive, []);
}

export function refreshAll(): void {
  for (const editor of vscode.window.visibleTextEditors) {
    applyToEditor(editor);
  }
}
