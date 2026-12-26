// ============================================================================
// TYPE SPACE HIGHLIGHT — VISUAL SHOWCASE (.ts)
// ----------------------------------------------------------------------------
// This file is NOT compiled or type-checked. It exists so you can open it in
// the editor and eyeball exactly which regions get the type-space background.
// Module specifiers in the import examples are illustrative only.
// ============================================================================

// ---------------------------------------------------------------------------
// 1. Interfaces — the ENTIRE declaration is type space (but not `export`)
// ---------------------------------------------------------------------------

export interface User {
  id: number;
  name: string;
  nickname?: string; // optional member
  address: Address;

  greet(msg: string): string; // method signature
}

interface Address {
  street: string;
  zip: number;
}

// interface inheritance — still fully highlighted
interface Admin extends User {
  role: "admin" | "owner"; // literal union member type
}

// generic interface
interface Box<T> {
  value: T;
}

interface Pair<K extends string, V = unknown> {
  key: K;
  val?: V;
}

// ---------------------------------------------------------------------------
// 2. Type aliases — entire declaration, nested expressions included
// ---------------------------------------------------------------------------

type ID = string | number;
type Maybe<T> = T | null | undefined;
type Tree = { value: number; children: Tree[] };
type Point = [number, number]; // tuple
type Named = [first: string, second?: number]; // labeled tuple
type Handler = (event: string, data: unknown) => void; // function type
type ReadonlyMap = { readonly [K in string]: number }; // mapped-ish
type ReadonlyKeys<T> = { readonly [K in keyof T]: T[K] }; // mapped type
type First<T extends unknown[]> = T[0]; // indexed access + constraint
type Unbox<T> = T extends (infer U)[] ? U : T; // conditional + infer
type Keys = keyof User; // keyof
type UserType = typeof user; // typeof in type position
type Json = string | number | boolean | null | Json[] | { [k: string]: Json }; // recursive union
type Template = `user-${number}`; // template literal type
type ImportAlias = import("./types").SomeType; // import type

// ---------------------------------------------------------------------------
// 3. Variable / parameter / return annotations (mixed executable code)
// ---------------------------------------------------------------------------

const user: User = createUser({ name: "Ada" });
let count = 0;
count = 41 as number; // `as` keyword + type highlighted together
const config = { retries: 3 } satisfies Record<string, number>; // satisfies
const forced = <User>{}; // angle-bracket assertion (type only)
const shout = (msg: string): string => msg.toUpperCase();
const result = shout("hi")!; // non-null assertion `!`
let definite!: string; // definite-assignment `!`

function createUser(data: { name: string }): User {
  const u: User = {
    id: 1,
    name: data.name,
    address: { street: "Main", zip: 1234 },
  };
  return u as User;
}

// generics on functions
function identity<T>(value: T): T {
  return value;
}
function first<T extends unknown[]>(arr: T): T[number] | undefined {
  return arr[0];
}

// this-parameter, optional and rest parameters
function log(this: Console, level: "info" | "warn", ...args: unknown[]): void {}

// ---------------------------------------------------------------------------
// 4. Classes — runtime declarations stay clean; type parts get tinted
// ---------------------------------------------------------------------------

class Animal {
  name: string = "";
  constructor(name: string) {
    this.name = name;
  }
}

//                       ^^^^^^^^^^^^^^ type space
class Dog extends Animal implements Pet {
  //      ^^^^^^^ runtime (constructor value)
  breed: string = "mixed";
  private age?: number; // optional property

  constructor(name: string, breed: string) {
    super(name);
    this.breed = breed;
  }

  speak(volume: number): string {
    return `${this.name} says woof`;
  }

  sit?(command: string): void {} // optional method — only the annotations tint
}

interface Pet {
  name: string;
}

// index signature — no runtime emit even inside a class
class Store {
  [key: string]: number;
}

// ---------------------------------------------------------------------------
// 5. Type-only imports / exports
// ---------------------------------------------------------------------------

import type { User as UserT } from "./types"; // whole statement
import type DefaultThing from "./types"; // whole statement
import { type Pet as PetT, Animal as AnimalV } from "./types"; // only `type Pet as PetT`

export type { UserT }; // whole statement
export { type PetT, AnimalV }; // only `type PetT`

// ---------------------------------------------------------------------------
// 6. typeof — type position vs runtime position
// ---------------------------------------------------------------------------

const runtimeCheck = typeof user === "object"; // NOT highlighted (runtime)
const snapshot: typeof user = user; // `typeof user` IS highlighted

// ---------------------------------------------------------------------------
// 7. Erased modifiers — compile-time only, no JS emit
// ---------------------------------------------------------------------------

declare const VERSION: string; // `declare` + `: string` tint
abstract class Shape {
  abstract area(): number; // `abstract` x2 + `: number`
}
class Circle extends Shape {
  //         ^^^^^^^ runtime (constructor value) — stays clean
  override area(): number {
    return Math.PI;
  }
  constructor(private readonly radius: number) {
    //        ^^^^^^^^^^^^^^^^       ^^^^^^^^ tint — `radius` itself stays clean
    super();
  }
}

// ---------------------------------------------------------------------------
// 8. Things that should stay CLEAN (runtime code)
// ---------------------------------------------------------------------------

const plain = 42;
function add(a: number, b: number): number {
  //          ^^^^^^^^   ^^^^^^^^ ^^^^^^^^  <- only these tint
  return a + b;
}
enum Direction {
  Up,
  Down,
} // enums are runtime — not highlighted as a block
const arrow = (x: number) => x * 2; // only `: number` tints
