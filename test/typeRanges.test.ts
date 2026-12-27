import { describe, expect, it } from "vitest";
import {
  computeTypeSpaceRanges,
  isSupportedTypeScriptFileName,
} from "../src/typeRanges";

/** Extract the highlighted source text for each merged range, in order. */
function highlighted(src: string, fileName = "file.ts"): string[] {
  return computeTypeSpaceRanges(src, fileName).map((r) =>
    src.slice(r.start, r.end),
  );
}

describe("type-space highlighting", () => {
  it("highlights only the type expressions in a mixed function", () => {
    const src = `function createUser(data: UserData): Account {
  const user: User = new User(data);
  return user;
}`;
    expect(highlighted(src)).toEqual([": UserData", ": Account", ": User"]);
  });

  it("highlights an entire interface declaration but not `export`", () => {
    const src = `export interface User {
  id: number;
  name: string;
}`;
    const ranges = computeTypeSpaceRanges(src);
    expect(ranges).toHaveLength(1);
    expect(src.slice(ranges[0]!.start, ranges[0]!.end)).toBe(
      `interface User {
  id: number;
  name: string;
}`,
    );
  });

  it("highlights an entire type alias including nested expressions", () => {
    const src = `type Tree = { value: number; children: Tree[] };`;
    expect(highlighted(src)).toEqual([
      `type Tree = { value: number; children: Tree[] }`,
    ]);
  });

  it("highlights keyword types in annotations", () => {
    const src = `function f(a: string, b: number): boolean {
  return true;
}`;
    expect(highlighted(src)).toEqual([": string", ": number", ": boolean"]);
  });

  it("highlights generic type parameters with constraints and defaults", () => {
    const src = `function identity<T extends object = {}>(value: T): T {
  return value;
}`;
    expect(highlighted(src)).toEqual([
      "<T extends object = {}>",
      ": T",
      ": T",
    ]);
  });

  it("highlights generic angle brackets on calls, news, and declarations", () => {
    expect(highlighted(`foo<User, Admin>(x);`)).toEqual(["<User, Admin>"]);
    expect(highlighted(`new Box<Map<string, number>>();`)).toEqual([
      "<Map<string, number>>",
    ]);
    expect(highlighted(`class C<T> { x?: T; y!: string }`)).toEqual([
      "<T>",
      "?: T",
      "!: string",
    ]);
    expect(highlighted(`const f = <T>(v: T): T => v;`)).toEqual([
      "<T>",
      ": T",
      ": T",
    ]);
  });

  it("highlights nested generic type expressions as one region", () => {
    const src = `declare const m: Map<string, User[]>;`;
    expect(highlighted(src)).toEqual(["declare", ": Map<string, User[]>"]);
  });

  it("highlights conditional, mapped, indexed access and infer types", () => {
    const src = `type X<T> = T extends infer U ? U[] : never;
type M = { [K in keyof T]: T[K] };`;
    const texts = highlighted(src);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain("T extends infer U ? U[] : never");
    expect(texts[1]).toContain("[K in keyof T]: T[K]");
  });

  it("highlights keyof/typeof/readonly operators in type position", () => {
    const src = `function keys(o: object): (keyof typeof o)[] {
  return [] as readonly string[];
}`;
    expect(highlighted(src)).toEqual([
      ": object",
      ": (keyof typeof o)[]",
      "as readonly string[]",
    ]);
  });

  it("highlights as/satisfies keywords merged with their type operand", () => {
    const src = `const a = x as User;
const b = y satisfies Config;
const c = z!;
let d!: number;
const e = y as const;`;
    expect(highlighted(src)).toEqual([
      "as User",
      "satisfies Config",
      "!",
      "!: number",
      "as const",
    ]);
  });

  it("highlights type-only imports and exports", () => {
    const src = `import type { A } from 'a';
import type B from 'b';
export type { C };
export type * as ns from 'd';`;
    const texts = highlighted(src);
    expect(texts).toHaveLength(4);
    expect(texts[0]).toBe(`import type { A } from 'a'`);
    expect(texts[1]).toBe(`import type B from 'b'`);
    expect(texts[2]).toBe(`export type { C }`);
    expect(texts[3]).toBe(`export type * as ns from 'd'`);
  });

  it("highlights only the type specifier in mixed imports/exports", () => {
    const src = `import { type A, b } from 'm';
export { type C, d };`;
    expect(highlighted(src)).toEqual(["type A", "type C"]);
  });

  it("does not highlight runtime typeof", () => {
    const src = `const t = typeof obj === 'string';
const u: typeof obj = obj;`;
    expect(highlighted(src)).toEqual([": typeof obj"]);
  });

  it("highlights implements types but keeps class extends value runtime", () => {
    const src = `class D extends Base<string> implements Iface<number>, Other {}`;
    expect(highlighted(src)).toEqual(["<string> implements Iface<number>, Other"]);
  });

  it("highlights class member type annotations but not the class itself", () => {
    const src = `class User {
  name: string = '';
  greet(msg: string): void {}
}`;
    expect(highlighted(src)).toEqual([": string", ": string", ": void"]);
  });

  it("highlights index signatures inside classes", () => {
    const src = `class Store {
  [key: string]: number;
}`;
    expect(highlighted(src)).toEqual(["[key: string]: number"]);
  });

  it("handles incomplete syntax while typing", () => {
    const src = `interface Foo {
  bar: Map<string,`;
    const texts = highlighted(src);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts[0]).toContain("interface Foo");
  });

  it("highlights type assertions in angle-bracket form", () => {
    const src = `const u = <User>data;`;
    expect(highlighted(src)).toEqual(["User"]);
  });

  it("works in .tsx files", () => {
    const src = `const el = <div>{user.name}</div>;
const u: User = fetchUser();`;
    expect(highlighted(src, "file.tsx")).toEqual([": User"]);
  });

  it("excludes comments (and the space before them) inside declarations", () => {
    const src = `export interface User {
  nickname?: string; // optional member
}`;
    expect(highlighted(src)).toEqual([
      `interface User {
  nickname?: string;`,
      `\n}`,
    ]);
  });

  it("excludes block comments inside type expressions", () => {
    const src = `type X = A /* mid */ | B;`;
    expect(highlighted(src)).toEqual(["type X = A", " | B"]);
  });

  it("excludes JSDoc comments inside declarations", () => {
    const src = `interface A {
  /** doc */
  x: number;
}`;
    const texts = highlighted(src);
    expect(texts.some((t) => t.includes("/** doc */"))).toBe(false);
    expect(texts[0]).toContain("interface A");
  });

  it("does not treat // inside regex literals as comments", () => {
    const src = `const r = /[//]/g as any;
const u: User = r;`;
    expect(highlighted(src)).toEqual(["as any", ": User"]);
  });

  it("does not highlight null literals or keywords in value positions", () => {
    const src = `const x = null;
const y = undefined;
function f(): null { return null; }`;
    expect(highlighted(src)).toEqual([": null"]);
  });

  it("highlights erased modifiers but not runtime ones", () => {
    const src = `class C {
  private readonly name: string;
  static count = 0;
}
declare const VERSION: string;`;
    expect(highlighted(src)).toEqual([
      "private readonly",
      ": string",
      "declare",
      ": string",
    ]);
  });

  it("highlights abstract and override while extends stays clean", () => {
    const src = `abstract class Base {
  abstract render(): void;
}
class Impl extends Base {
  override render(): void {}
}`;
    expect(highlighted(src)).toEqual([
      "abstract",
      "abstract",
      ": void",
      "override",
      ": void",
    ]);
  });

  it("highlights modifiers on constructor parameter properties", () => {
    const src = `class C {
  constructor(private readonly id: string) {}
}`;
    expect(highlighted(src)).toEqual(["private readonly", ": string"]);
  });

  it("highlights declare on ambient function and module declarations", () => {
    const src = `declare function load(): Promise<Data>;
declare module "fs" {}`;
    expect(highlighted(src)).toEqual(["declare", ": Promise<Data>", "declare"]);
  });

  it("does not extend optional method signatures over the parameter list", () => {
    const src = `class C {
  greet?(msg: string): void {}
}`;
    expect(highlighted(src)).toEqual(["?", ": string", ": void"]);
  });

  it("keeps generic brackets on optional generic methods", () => {
    const src = `class C {
  m?<T>(x: T): void {}
}`;
    expect(highlighted(src)).toEqual(["?<T>", ": T", ": void"]);
  });

  it("handles optional method signatures and abstract/async variants", () => {
    expect(highlighted(`class C { m?(x: string): void; }`)).toEqual([
      "?",
      ": string",
      ": void",
    ]);
    expect(
      highlighted(`abstract class C { abstract m?(x: number): void; }`),
    ).toEqual(["abstract", "abstract", "?", ": number", ": void"]);
    expect(
      highlighted(`class C { async m?(x: string): Promise<void> {} }`),
    ).toEqual(["?", ": string", ": Promise<void>"]);
  });

  it("keeps introducer punctuation on optional parameters and arrows", () => {
    expect(highlighted(`function f(a?: string): void {}`)).toEqual([
      "?: string",
      ": void",
    ]);
    expect(highlighted(`const f = (a?: string): void => {};`)).toEqual([
      "?: string",
      ": void",
    ]);
  });

  it("parses .mts files with ESM syntax (top-level await, import.meta)", () => {
    const src = `import type { User } from './types';
const load = async (): Promise<User> => user;
const u: User = await load();
const url = import.meta.url;`;
    expect(highlighted(src, "file.mts")).toEqual([
      `import type { User } from './types'`,
      ": Promise<User>",
      ": User",
    ]);
  });

  it("parses .cts files with CJS syntax (import =, export =)", () => {
    const src = `import dep = require('./dep');
const opts: dep.Options = dep.defaults;
export = dep;`;
    expect(highlighted(src, "file.cts")).toEqual([": dep.Options"]);
  });

  it("does not parse .mts as JSX (generic arrows stay generic)", () => {
    const src = `const f = <T>(x: T): T => x;`;
    expect(highlighted(src, "file.mts")).toEqual(["<T>", ": T", ": T"]);
    expect(highlighted(src, "file.cts")).toEqual(["<T>", ": T", ": T"]);
  });

  it("produces identical ranges for .mts/.cts and .ts on shared syntax", () => {
    const src = `export interface User { id: number }
function greet(u: User): string { return u.id; }`;
    const ts = computeTypeSpaceRanges(src, "a.ts");
    expect(computeTypeSpaceRanges(src, "a.mts")).toEqual(ts);
    expect(computeTypeSpaceRanges(src, "a.cts")).toEqual(ts);
    expect(computeTypeSpaceRanges(src, "a.d.mts")).toEqual(ts);
    expect(computeTypeSpaceRanges(src, "a.d.cts")).toEqual(ts);
  });
});

describe("isSupportedTypeScriptFileName", () => {
  it.each([
    "a.ts",
    "a.tsx",
    "a.d.ts",
    "a.mts",
    "a.cts",
    "a.d.mts",
    "a.d.cts",
    "a.test.mts",
    "A.MTS",
    "Untitled-1",
  ])("accepts %s", (name) => {
    expect(isSupportedTypeScriptFileName(name)).toBe(true);
  });

  it.each(["a.js", "a.jsx", "a.mjs", "a.cjs", "a.json", "a.css", "a.mtsx"])(
    "rejects %s",
    (name) => {
      expect(isSupportedTypeScriptFileName(name)).toBe(false);
    },
  );
});
