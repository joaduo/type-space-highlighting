import { describe, expect, it } from "vitest";
import { computeCamouflageTokens } from "../src/camoTokens";

/** Token texts + categories for a snippet, in source order. */
function lex(text: string) {
  return computeCamouflageTokens(text, "file.ts").map((t) => [
    text.slice(t.start, t.end),
    t.category,
  ]);
}

describe("computeCamouflageTokens", () => {
  it("splits an annotation into punctuation + type tokens", () => {
    expect(lex("const u: User = f();")).toEqual([
      [":", "punctuation"],
      ["User", "type"],
    ]);
  });

  it("classifies keyword types, operators and identifiers", () => {
    expect(lex("type A = string | keyof B;")).toEqual([
      ["type", "keyword"],
      ["A", "type"],
      ["=", "punctuation"],
      ["string", "keyword"],
      ["|", "punctuation"],
      ["keyof", "keyword"],
      ["B", "type"],
    ]);
  });

  it("classifies literals inside types", () => {
    const text = 'type A = "x" | 42 | true;';
    const cats = lex(text);
    expect(cats).toContainEqual(['"x"', "literal"]);
    expect(cats).toContainEqual(["42", "literal"]);
    expect(cats).toContainEqual(["|", "punctuation"]);
  });

  it("treats generic brackets and commas as punctuation", () => {
    expect(lex("foo<User, Admin>(x);")).toEqual([
      ["<", "punctuation"],
      ["User", "type"],
      [",", "punctuation"],
      ["Admin", "type"],
      [">", "punctuation"],
    ]);
  });

  it("covers whole declarations including keywords", () => {
    const cats = lex("interface I { x: string }");
    expect(cats[0]).toEqual(["interface", "keyword"]);
    expect(cats).toContainEqual(["I", "type"]);
    expect(cats).toContainEqual(["x", "type"]);
    expect(cats).toContainEqual(["string", "keyword"]);
  });

  it("excludes comments (no tokens emitted for them)", () => {
    const text = "interface I {\n  x: string; // note\n}";
    const toks = computeCamouflageTokens(text);
    const joined = toks.map((t) => text.slice(t.start, t.end)).join(" ");
    expect(joined).not.toContain("note");
  });
});
