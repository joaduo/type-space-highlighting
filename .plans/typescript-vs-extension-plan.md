# TypeScript Type-Space Background Highlighting — VS Code Extension — Plan

## Goals

- Build a **VS Code extension** (compatible with this IDE, Devin Desktop /
  Windsurf, and regular VS Code) that paints a subtle **background color**
  over TypeScript "type space" regions: the parts of source code that only
  exist at compile time and are erased in the emitted JavaScript.
- No foreground recoloring of keywords/identifiers — the signal is a
  background tint so type regions are distinguishable from executable code
  at a glance.
- Highlight must follow **real AST boundaries**: `data: UserData` highlights
  only the type expression, never the whole line or enclosing function.
- All code, comments, and docs in **English**.
- First version ships with a README containing install/test steps and a
  `.vsix` package workflow.

## Confirmed decisions

| Decision | Choice |
|---|---|
| Editors in scope | **All visible** `.ts`/`.tsx` editors |
| File types | `.ts` and `.tsx` only (`.mts`/`.cts` deferred) |
| Testing | **Vitest** unit tests for the AST→ranges engine (pure Node, no VS Code host) |
| Default color | **Auto per theme kind** (separate subtle defaults for dark/light; user setting overrides) |

## API check (done)

VS Code exposes `vscode.TextEditorDecorationType` with
`DecorationRenderOptions.backgroundColor` — exactly what we need. No
workarounds required; this is a standard extension, not an editor fork.

## Core design

### Two-layer architecture

```
src/
├── typeRanges.ts     # PURE: source text → [{start, end}] offsets.
│                     #   Uses the TypeScript Compiler API. No vscode imports → vitest-testable.
├── decorations.ts    # vscode glue: merge offsets → Ranges, manage
│                     #   TextEditorDecorationType instances (dark/light), apply/clear per editor.
└── extension.ts      # activation, event wiring, debounce, settings reads.
```

Keeping the AST→ranges logic free of `vscode` imports is the key decision:
it makes the entire highlight spec unit-testable in plain Node.

### Parsing strategy

- `ts.createSourceFile(fileName, text, ScriptTarget.Latest, true, scriptKind)`
  per document — a **single-file syntax parse**, no program, no language
  service, no project-wide work. Typical files parse in ~1–5 ms.
- This is sufficient because highlighting is **syntactic**: every rule
  below is decidable from node kinds alone. Semantic info is unnecessary
  (and `typeof` in type position vs. value position is already a different
  node kind: `TypeQuery` vs `TypeOfExpression`).
- Recompute triggers (all cheap):
  - `workspace.onDidChangeTextDocument` — filtered to `languageId` ∈
    `{typescript, typescriptreact}` **and** currently visible editors,
    debounced ~150 ms.
  - `window.onDidChangeVisibleTextEditors` / `onDidChangeActiveTextEditor`.
  - `workspace.onDidChangeConfiguration` for our section +
    `window.onDidChangeActiveColorTheme`.
- Per-editor state: `{ decorations: TextEditorDecoration[] }`; dispose and
  re-set on each recompute. Old decorations are always cleared first.
- Sanity cap: skip documents > ~1 MB (pathological generated files).

### Which AST nodes become highlight ranges

Offsets come from `node.getStart(sourceFile)` (skips trivia) to `node.end`.

**A. Whole-declaration highlights** (per spec: "entire declaration"):

| Node | Range |
|---|---|
| `InterfaceDeclaration` | `interface` keyword → `node.end` (excludes `export`/`default` modifiers) |
| `TypeAliasDeclaration` | `type` keyword → `node.end` |
| `ImportDeclaration` where `importClause.isTypeOnly` (`import type ...`) | whole statement |
| `ExportDeclaration` where `isTypeOnly` (`export type ...`) | whole statement |
| `ImportSpecifier` / `ExportSpecifier` with `isTypeOnly` (mixed `import { type Foo, Bar }`) | the specifier (`type Foo`) |

**B. Type expressions** — any node whose kind is in
`[SyntaxKind.FirstTypeNode, SyntaxKind.LastTypeNode]`. This single check
covers: `TypeReference`, `TypeQuery` (`typeof X` in type position),
`TypeLiteral`, `ArrayType`, `TupleType`, `UnionType`, `IntersectionType`,
`ConditionalType`, `InferType`, `MappedType`, `IndexedAccessType`,
`TypeOperator` (`keyof`/`readonly`/`unique`), `ParenthesizedType`,
`FunctionType`, `ConstructorType`, `TypePredicate`, `ImportType`,
`LiteralType`, `TemplateLiteralType`, `NamedTupleMember`, `OptionalType`,
`RestType`. Nested type expressions are covered automatically because every
type node is visited.

**C. Type parameters** — `TypeParameterDeclaration` (whole node: name +
`extends` constraint + `= default`). Covers generics on functions, classes,
interfaces, type aliases, methods.

**D. Annotations** — any node with a `.type` that is a TypeNode:
variable declarations (`const user: User`), parameters (`data: UserData`),
property signatures/declarations, return types on functions/methods/
constructors/accessors/arrows, index signatures, call/construct signatures.
This is the mixed-expression case: only the type expression is highlighted,
never the statement around it.

**E. Type-position operators/expressions** — for `AsExpression`,
`SatisfiesExpression`, and `TypeAssertion` (`<T>expr`): highlight **only**
the `.type` node (the `as`/`satisfies` keywords and `<T>` assertion
punctuation stay unhighlighted). Same for `NonNullExpression` (`x!`):
highlight just the `!` token — it is erased at compile time.

**F. Heritage clauses** — `ExpressionWithTypeArguments`:
- `implements` clause (class): highlight the whole node — in implements
  position the expression *is* a type reference.
- `extends` clause (class): highlight only `.typeArguments` — the extended
  expression is a runtime value (`class A extends B` keeps `B` unlit).
- `interface ... extends ...`: covered by rule A (whole declaration).

### Explicitly NOT highlighted (v1)

- `class`/`enum`/`namespace`/`function` declarations as a whole — they emit
  runtime code. Only their type members/annotations do (rules B–F apply
  inside them).
- `declare` modifiers on statements, `const enum`, ambient namespaces —
  partial coverage via their inner annotations only.
- Comments are subtracted from highlight ranges (including the whitespace
  before a same-line comment), so `code; // note` keeps the comment clean.
- Runtime `typeof x` (`TypeOfExpression`), `.d.ts`-specific
  handling (works automatically anyway).
- Type punctuation IS tinted so erasing the highlight leaves plain JS:
  the `:`/`?`/`!` before annotations, `as`/`satisfies`/`implements`
  keywords, and `<`/`>` of generic parameter/argument lists (added after
  visual QA — they merge with adjacent type expressions). `extends` and
  angle-bracket *assertions* stay clean (`extends` binds a runtime value).

### Range merging

Nested type nodes produce overlapping ranges (e.g. `User[]` contains
`User`). Overlapping background decorations render inconsistently, so:

1. Collect raw `{start, end}` offsets during traversal.
2. Sort by `start`; merge when `next.start <= current.end` (overlap or
   adjacency) into a single span.
3. Convert merged offsets → `vscode.Range` via `document.positionAt`.

Result: one contiguous tinted region per type expression cluster — e.g.
`Promise<Map<string, User[]>>` becomes a single range.

## Configuration

Contributed via `package.json → contributes.configuration` (works at
workspace level — no user-settings edits needed):

| Setting | Type | Default | Meaning |
|---|---|---|---|
| `typescript.typeSpaceHighlight.enabled` | boolean | `true` | Master switch |
| `typescript.typeSpaceHighlight.background` | string | `""` | Hex color (`#rrggbb`/`#rrggbbaa`). Empty → auto per theme kind |
| `typescript.typeSpaceHighlight.backgroundLight` | string | `""` | Optional override for light themes |

Auto defaults (tunable during implementation): dark ≈ `#383b57`-family
subtle indigo, light ≈ `#e2e5f5`-family. Implementation: two
`TextEditorDecorationType`s (dark/light); pick by
`window.activeColorTheme.kind`, refresh on theme change.

## Repo layout

```
typescript-vs-extension/
├── .plans/typescript-vs-extension-plan.md
├── package.json               # engine ^1.85.0, contributes.configuration,
│                              #   activationEvents: onLanguage:typescript(react)
├── tsconfig.json              # strict, NodeNext-ish bundler resolution
├── esbuild.mjs                # bundle src/extension.ts → dist/extension.js
├── .gitignore / .vscodeignore
├── README.md                  # what it does, settings, install & dev steps
├── src/
│   ├── extension.ts
│   ├── typeRanges.ts
│   └── decorations.ts
└── test/
    └── typeRanges.test.ts     # vitest: fixture source → expected ranges
```

Toolchain: `typescript` (compiler API + types), `esbuild` (bundle),
`vitest` (unit tests), `@types/vscode`, `@vscode/vsce` (package `.vsix`).
Scripts: `npm run compile` (esbuild), `npm run watch`, `npm test`,
`npm run package` (`vsce package --no-dependencies`).

## Build order

1. **Phase 0 — Scaffold**: `git init`, `package.json`, `tsconfig.json`,
   `esbuild.mjs`, `.gitignore`, `.vscodeignore`, minimal `src/extension.ts`
   that activates on TS languages, root `README.md` skeleton.
2. **Phase 1 — Range engine + tests**: `typeRanges.ts` implementing rules
   A–F + merging; vitest suite covering the full validation matrix below.
   Green tests before any UI work.
3. **Phase 2 — Decorations + wiring**: `decorations.ts`, settings
   contribution, theme-aware decoration types, debounce + event wiring in
   `extension.ts`.
4. **Phase 3 — Package & verify**: `npm run package` → `.vsix`; test in the
   Extension Development Host (`devin-desktop --extensionDevelopmentPath`
   or F5); manual pass over the validation matrix; capture screenshots;
   finish README (install from VSIX + dev workflow + limitations).
5. **Phase 4 — Polish (optional)**: toggle command + status-bar entry,
   `.mts`/`.cts`, `ThemeColor`-based defaults, semantic-token hybrid.

## Validation matrix (from spec — each gets a vitest fixture)

- [ ] `interface` declaration (whole body tinted, `export` keyword not)
- [ ] `type` alias incl. nested expressions
- [ ] Parameter annotation `data: UserData`, return type `): User`,
      variable annotation `const user: User` — and the surrounding
      executable code stays clean (`new User(data)`, `return user`)
- [ ] Generics: `<T extends Foo = Bar>`, `Promise<User>`, `foo<User>()`
- [ ] Nested types: `Map<string, User[]>`, unions, tuples
- [ ] Conditional `T extends U ? X : Y`, mapped `{ [K in keyof T]: ... }`,
      indexed access `T[K]`, `infer`
- [ ] `as User`, `satisfies User`, `<User>expr`, `x!`
- [ ] `import type { X }`, `export type { X }`, mixed
      `import { type A, b }`
- [ ] `typeof` in type position (`type T = typeof obj`) highlighted;
      runtime `typeof obj === 'x'` untouched
- [ ] Class used as type (`const u: User`) and as value
      (`new User()`, `class User { name: string }`) — only type parts tint
- [ ] `implements` vs `extends` heritage difference
- [ ] Overlapping/nested ranges merged into contiguous spans
- [ ] Incomplete syntax while typing (unclosed `{`, half-typed generics)
      — parser recovers, decorations stay sane

Manual check in the dev host: open a real `.ts` file, confirm tint covers
exactly the type regions; toggle `enabled` off/on via workspace settings.

## README contents (v1)

- What it does + screenshot(s).
- Settings table.
- **Install (packaged)**: `npm install && npm run package`, then
  `devin-desktop --install-extension typescript-vs-extension-<ver>.vsix`
  (this IDE) or `code --install-extension ...` (VS Code); or Extensions
  view → *Install from VSIX*.
- **Develop**: `npm install`, `npm run watch`, open the extension folder,
  F5 / `devin-desktop --extensionDevelopmentPath=<path> <test-folder>`.
- Known limitations (syntax-only, v1 node coverage, `.mts`/`.cts` excluded).

## Known limitations / out of scope (v1)

- Syntax-only analysis — no cross-file or semantic info (by design; keeps
  it fast and self-contained).
- `.mts`/`.cts`/`.js` not handled; enums/namespaces only partially covered.
- Whole `declare`/ambient statements not tinted as blocks.
- No marketplace publishing (local `.vsix` only); needs a VS Marketplace
  publisher account if ever published.
- Decoration color is a flat background — no per-node-kind differentiation
  (that would be a different feature).

## Open questions

- None blocking. During implementation we may tune: exact default hex
  values per theme, debounce ms, the 1 MB cap.
