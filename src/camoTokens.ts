import * as ts from "typescript";
import { computeTypeSpaceRanges } from "./typeRanges";

/**
 * Token categories used by camouflage mode. Each category gets its own
 * configurable base color that is interpolated toward the editor background
 * by the camouflage percentage — preserving per-category hues instead of
 * collapsing everything to a neutral gray.
 */
export type CamouflageCategory =
  | "type"
  | "keyword"
  | "punctuation"
  | "literal";

export interface CamouflageToken {
  start: number;
  end: number;
  category: CamouflageCategory;
}

function categoryOf(kind: ts.SyntaxKind): CamouflageCategory {
  if (kind === ts.SyntaxKind.Identifier) return "type";
  if (
    kind >= ts.SyntaxKind.FirstKeyword &&
    kind <= ts.SyntaxKind.LastKeyword
  ) {
    return "keyword";
  }
  if (
    kind >= ts.SyntaxKind.FirstLiteralToken &&
    kind <= ts.SyntaxKind.LastLiteralToken
  ) {
    return "literal";
  }
  return "punctuation";
}

/**
 * Split the merged type-space blocks into individual tokens with a
 * camouflage category. Reuses `computeTypeSpaceRanges` (AST-accurate,
 * comment-free blocks) and tokenizes each block with the TS scanner —
 * safe because blocks contain only real type-space syntax.
 */
export function computeCamouflageTokens(
  text: string,
  fileName = "file.ts",
): CamouflageToken[] {
  const blocks = computeTypeSpaceRanges(text, fileName);
  const out: CamouflageToken[] = [];
  for (const b of blocks) {
    const fragment = text.slice(b.start, b.end);
    const scanner = ts.createScanner(
      ts.ScriptTarget.Latest,
      /* skipTrivia */ true,
      ts.LanguageVariant.Standard,
      fragment,
    );
    let kind = scanner.scan();
    while (kind !== ts.SyntaxKind.EndOfFileToken) {
      out.push({
        start: b.start + scanner.getTokenPos(),
        end: b.start + scanner.getTextPos(),
        category: categoryOf(kind),
      });
      kind = scanner.scan();
    }
  }
  return out;
}
