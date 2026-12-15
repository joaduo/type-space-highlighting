import { describe, expect, it } from "vitest";
import {
  applyIntensity,
  applyTint,
  camouflageTextColor,
  normalizeHex,
} from "../src/colorUtils";

describe("normalizeHex", () => {
  it("normalizes shorthand and validates", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("#aabbcc")).toBe("#aabbcc");
    expect(normalizeHex("#aabbcc80")).toBe("#aabbcc80");
    expect(normalizeHex("#abcd")).toBe("#aabbccdd");
    expect(normalizeHex("not-a-color")).toBeUndefined();
    expect(normalizeHex("")).toBeUndefined();
  });
});

describe("applyTint", () => {
  it("is a no-op for achromatic tints (black/gray/white)", () => {
    const base = "#3d4160";
    expect(applyTint(base, "#000000")).toBe("#3d4160ff");
    expect(applyTint(base, "#808080")).toBe("#3d4160ff");
    expect(applyTint(base, "#ffffff")).toBe("#3d4160ff");
  });

  it("shifts hue toward the tint while keeping lightness", () => {
    // bluish base + red tint -> warm/reddish result
    const out = applyTint("#3d4160", "#ff0000");
    expect(out).toMatch(/^#[0-9a-f]{8}$/);
    const r = parseInt(out.slice(1, 3), 16);
    const g = parseInt(out.slice(3, 5), 16);
    const b = parseInt(out.slice(5, 7), 16);
    expect(r).toBeGreaterThan(b); // red channel now dominates
    expect(g).toBeLessThan(r);
  });

  it("keeps the result subtle (low saturation)", () => {
    const out = applyTint("#3d4160", "#00ff00");
    const r = parseInt(out.slice(1, 3), 16);
    const g = parseInt(out.slice(3, 5), 16);
    const b = parseInt(out.slice(5, 7), 16);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    // channel spread stays modest — not a neon green
    expect(max - min).toBeLessThan(90);
  });

  it("returns base unchanged for invalid inputs", () => {
    expect(applyTint("#3d4160", "junk")).toBe("#3d4160ff");
    expect(applyTint("junk", "#ff0000")).toBe("junk");
    expect(applyTint("#3d4160", undefined)).toBe("#3d4160ff");
  });
});

describe("applyIntensity", () => {
  it("scales alpha by percent", () => {
    expect(applyIntensity("#3d4160", 100)).toBe("#3d4160ff");
    expect(applyIntensity("#3d4160", 50)).toBe("#3d416080");
    expect(applyIntensity("#3d4160", 0)).toBe("#3d416000");
    expect(applyIntensity("#3d4160", 200)).toBe("#3d4160ff");
    expect(applyIntensity("#3d4160", -10)).toBe("#3d416000");
  });

  it("multiplies existing alpha", () => {
    expect(applyIntensity("#3d416080", 50)).toBe("#3d416040");
  });
});

describe("camouflageTextColor", () => {
  it("returns neutral rgba fading toward transparent as percent grows", () => {
    expect(camouflageTextColor("dark", 0)).toBe("rgba(204, 204, 204, 1.000)");
    expect(camouflageTextColor("dark", 50)).toBe("rgba(204, 204, 204, 0.500)");
    expect(camouflageTextColor("dark", 100)).toBe("rgba(204, 204, 204, 0.000)");
  });

  it("uses darker neutrals for light themes", () => {
    expect(camouflageTextColor("light", 50)).toBe("rgba(68, 68, 68, 0.500)");
  });

  it("clamps percent to 0-100", () => {
    expect(camouflageTextColor("dark", -20)).toBe("rgba(204, 204, 204, 1.000)");
    expect(camouflageTextColor("dark", 250)).toBe("rgba(204, 204, 204, 0.000)");
  });
});
