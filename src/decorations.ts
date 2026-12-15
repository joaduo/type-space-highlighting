import * as vscode from "vscode";
import { computeTypeSpaceRanges } from "./typeRanges";
import {
  applyIntensity,
  applyTint,
  camouflageTextColor,
  normalizeHex,
} from "./colorUtils";

export const SECTION = "typescript.typeSpaceHighlight";

/** Skip pathologically large files (generated bundles, etc.). */
const MAX_DOCUMENT_CHARS = 1_000_000;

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

function isLightTheme(): boolean {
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

/** Camouflage percentage (0-100), clamped. 0 disables camouflage. */
function camouflagePercent(): number {
  const v = vscode.workspace
    .getConfiguration(SECTION)
    .get<number>("camouflage", 0);
  return Math.min(100, Math.max(0, v));
}

function ensureDecorationTypes(isLight: boolean): {
  dark: vscode.TextEditorDecorationType;
  light: vscode.TextEditorDecorationType;
} {
  const { dark, light: lightBase, tint } = resolveColors();
  const camo = camouflagePercent();
  // Camouflage fades BOTH the type-space text and the background tint
  // toward the editor background: at 100% only the plain background
  // remains visible.
  const percent = (intensityPercent() * (100 - camo)) / 100;
  const key = `${dark}|${lightBase}|${tint ?? ""}|${percent}|${camo}`;
  if (types && typesKey === key) return types;
  types?.dark.dispose();
  types?.light.dispose();
  const toBg = (base: string) =>
    applyIntensity(applyTint(base, tint), percent);
  const camoOpts = (kind: "dark" | "light", bg: string) =>
    camo > 0
      ? {
          color: camouflageTextColor(kind, camo),
          backgroundColor: bg,
        }
      : { backgroundColor: bg };
  types = {
    dark: vscode.window.createTextEditorDecorationType(
      camoOpts("dark", toBg(dark)),
    ),
    light: vscode.window.createTextEditorDecorationType(
      camoOpts("light", toBg(lightBase)),
    ),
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
  const light = isLightTheme();
  const t = ensureDecorationTypes(light);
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
  // In camouflage mode both slots hold the same decoration type — set once.
  editor.setDecorations(active, ranges);
  if (inactive !== active) {
    editor.setDecorations(inactive, []);
  }
}

export function refreshAll(): void {
  for (const editor of vscode.window.visibleTextEditors) {
    applyToEditor(editor);
  }
}
