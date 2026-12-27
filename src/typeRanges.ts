import * as ts from "typescript";

/**
 * Half-open source range in UTF-16 code units, matching `document.positionAt`
 * offsets in the extension host.
 */
export interface SourceRange {
  start: number;
  end: number;
}

/**
 * Keyword token kinds that only ever appear as types (`string`, `number`, ...).
 * They are not TypeNodes: the parser stores them directly in `.type` slots.
 * `NullKeyword` is deliberately excluded — it is also the `null` literal
 * expression, and `type A = null` is already covered by `LiteralType`.
 */
const KEYWORD_TYPE_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.AnyKeyword,
  ts.SyntaxKind.UnknownKeyword,
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.ObjectKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.BigIntKeyword,
  ts.SyntaxKind.StringKeyword,
  ts.SyntaxKind.SymbolKeyword,
  ts.SyntaxKind.VoidKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.NeverKeyword,
  ts.SyntaxKind.IntrinsicKeyword,
]);

/**
 * Modifier keywords erased at compile time — pure type-space syntax.
 * Runtime modifiers (`static`, `async`, `export`, `default`, `accessor`)
 * are deliberately excluded. `#private` fields are unaffected: they are
 * PrivateIdentifier tokens, not the `private` keyword.
 */
const ERASED_MODIFIER_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PublicKeyword,
  ts.SyntaxKind.PrivateKeyword,
  ts.SyntaxKind.ProtectedKeyword,
  ts.SyntaxKind.AbstractKeyword,
  ts.SyntaxKind.ReadonlyKeyword,
  ts.SyntaxKind.DeclareKeyword,
  ts.SyntaxKind.OverrideKeyword,
]);

const SUPPORTED_FILE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts"];

/**
 * Whether a file name belongs to a TypeScript document this extension
 * highlights: `.ts`/`.tsx`/`.mts`/`.cts` (including `.d.*` variants) or an
 * untitled/extensionless document. Pure — testable without VS Code.
 */
export function isSupportedTypeScriptFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (SUPPORTED_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return true;
  }
  // Untitled or extensionless TypeScript documents.
  return !/\.[a-z0-9]+$/.test(lower);
}

function scriptKindForFileName(fileName: string): ts.ScriptKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function isTypeSpaceKind(kind: ts.SyntaxKind): boolean {
  return (
    (kind >= ts.SyntaxKind.FirstTypeNode && kind <= ts.SyntaxKind.LastTypeNode) ||
    KEYWORD_TYPE_KINDS.has(kind)
  );
}

/**
 * Compute the source ranges that belong to TypeScript "type space" — the
 * parts of a file that only exist at compile time. Pure function: no VS Code
 * imports, so it is unit-testable in plain Node.
 *
 * The parser recovers from incomplete syntax, so callers can invoke this on
 * every debounced keystroke safely.
 */
export function computeTypeSpaceRanges(
  text: string,
  fileName = "file.ts",
): SourceRange[] {
  const sf = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    scriptKindForFileName(fileName),
  );

  const ranges: SourceRange[] = [];

  const push = (start: number, end: number): void => {
    if (end > start) ranges.push({ start, end });
  };

  const pushNode = (node: ts.Node): void => push(node.getStart(sf), node.end);

  /** Statement-like ranges exclude the trailing semicolon. */
  const pushStatement = (node: ts.Node, start: number): void => {
    let end = node.end;
    if (end > start && sf.text[end - 1] === ";") {
      end -= 1;
    }
    push(start, end);
  };

  /** Start of a declaration keyword, skipping modifiers like `export`. */
  const keywordStart = (node: ts.Node, kind: ts.SyntaxKind): number => {
    for (const child of node.getChildren(sf)) {
      if (child.kind === kind) return child.getStart(sf);
    }
    return node.getStart(sf);
  };

  /** Highlight a keyword token child (e.g. `as`, `implements`). */
  const pushKeyword = (node: ts.Node, kind: ts.SyntaxKind): void => {
    for (const child of node.getChildren(sf)) {
      if (child.kind === kind) {
        push(child.getStart(sf), child.end);
        return;
      }
    }
  };

  /**
   * Start offset for a type node. When the node fills its parent's `.type`
   * slot (annotations, return types, `as`/`satisfies` operands have no
   * colon), the range is extended left over the `:`, `?` and `!` tokens so
   * `x?: T` highlights as `?: T` — deleting the tint leaves plain JS.
   * Only the trailing run of such tokens counts: children arrive in
   * source order, so the first match after a non-matching child is the
   * run's start. This keeps e.g. the `?` of an optional method
   * (`m?(x: T): void`) from being pulled into the return type's range.
   */
  const typeNodeStart = (node: ts.Node): number => {
    const nodeStart = node.getStart(sf);
    const parent = node.parent;
    if (!parent || (parent as { type?: ts.Node }).type !== node) {
      return nodeStart;
    }
    let start = nodeStart;
    let runStart = -1;
    for (const child of parent.getChildren(sf)) {
      if (child.end > nodeStart) break;
      const isIntroducer =
        child.kind === ts.SyntaxKind.ColonToken ||
        child.kind === ts.SyntaxKind.QuestionToken ||
        child.kind === ts.SyntaxKind.ExclamationToken;
      if (!isIntroducer) {
        runStart = -1;
      } else if (runStart < 0) {
        runStart = child.getStart(sf);
      }
    }
    if (runStart >= 0) start = runStart;
    return start;
  };

  const pushTypeNode = (node: ts.Node): void =>
    push(typeNodeStart(node), node.end);

  /**
   * `<` `>` brackets around type parameter/argument lists on non-type
   * nodes (`foo<A>()`, `function f<T>()`, `class C<T>`). Type nodes don't
   * need this — their brackets are already inside their own range.
   */
  const pushAngleBrackets = (node: ts.Node): void => {
    const holder = node as {
      typeParameters?: ts.NodeArray<ts.Node>;
      typeArguments?: ts.NodeArray<ts.Node>;
    };
    const list = holder.typeParameters ?? holder.typeArguments;
    if (!list || list.length === 0) return;
    const firstStart = list[0]!.getStart(sf);
    const lastEnd = list[list.length - 1]!.end;
    let lt: ts.Node | undefined;
    let gt: ts.Node | undefined;
    for (const child of node.getChildren(sf)) {
      if (
        child.kind === ts.SyntaxKind.LessThanToken &&
        child.end <= firstStart
      ) {
        lt = child;
      } else if (
        child.kind === ts.SyntaxKind.GreaterThanToken &&
        child.getStart(sf) >= lastEnd
      ) {
        gt = child;
        break;
      }
    }
    if (lt && gt) push(lt.getStart(sf), gt.end);
  };

  const visit = (node: ts.Node): void => {
    // Compile-time-only modifiers (`public`, `declare`, `readonly`, ...).
    // Runs before the early returns so e.g. `declare interface I {}`
    // still highlights the `declare` keyword.
    if (ts.canHaveModifiers(node)) {
      for (const mod of ts.getModifiers(node) ?? []) {
        if (ERASED_MODIFIER_KINDS.has(mod.kind)) {
          push(mod.getStart(sf), mod.end);
        }
      }
    }

    // Whole-declaration type-space regions.
    if (ts.isInterfaceDeclaration(node)) {
      pushStatement(node, keywordStart(node, ts.SyntaxKind.InterfaceKeyword));
      return;
    }
    if (ts.isTypeAliasDeclaration(node)) {
      pushStatement(node, keywordStart(node, ts.SyntaxKind.TypeKeyword));
      return;
    }
    if (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    if (ts.isExportDeclaration(node) && node.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    if (ts.isImportEqualsDeclaration(node) && node.isTypeOnly) {
      pushStatement(node, node.getStart(sf));
      return;
    }
    // Mixed imports/exports: `import { type A, b }` / `export { type A }`.
    if (
      (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) &&
      node.isTypeOnly
    ) {
      pushNode(node);
      return;
    }
    // Generics: `<T extends Foo = Bar>` — the whole type parameter is erased.
    if (ts.isTypeParameterDeclaration(node)) {
      pushNode(node);
      return;
    }
    // Index signatures have no runtime emit even inside classes.
    if (ts.isIndexSignatureDeclaration(node)) {
      pushStatement(node, node.getStart(sf));
      return;
    }

    // Heritage clauses: `implements I` references a type; `extends B` keeps
    // `B` as a runtime value but its type arguments remain type space.
    if (ts.isExpressionWithTypeArguments(node)) {
      const hc = node.parent;
      if (hc && ts.isHeritageClause(hc)) {
        if (hc.token === ts.SyntaxKind.ImplementsKeyword) {
          pushNode(node);
        } else {
          pushAngleBrackets(node);
          node.typeArguments?.forEach(visit);
          visit(node.expression);
        }
        return;
      }
    }

    // Erased keywords that introduce type space: `as`/`satisfies` casts and
    // the `implements` heritage keyword (`extends` stays clean — it binds a
    // runtime value). Adjacent type nodes merge with these via the
    // whitespace-gap rule, producing e.g. a single `as User` region.
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) {
      pushKeyword(node, ts.SyntaxKind.ImplementsKeyword);
    } else if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
      pushKeyword(
        node,
        ts.isAsExpression(node)
          ? ts.SyntaxKind.AsKeyword
          : ts.SyntaxKind.SatisfiesKeyword,
      );
    }

    // Every TypeNode kind (references, unions, conditionals, mapped types,
    // `typeof`/`keyof`/`infer` in type position, import types, ...) plus the
    // keyword types (`string`, `number`, ...) that live in `.type` slots.
    if (isTypeSpaceKind(node.kind)) {
      pushTypeNode(node);
      return;
    }

    // `<` `>` of generic parameter/argument lists on calls, declarations,
    // etc. Self-guards on the presence of typeParameters/typeArguments.
    pushAngleBrackets(node);

    // Erased `!`: postfix non-null assertion and definite-assignment `!`.
    if (ts.isNonNullExpression(node)) {
      const bang = node
        .getChildren(sf)
        .find((c) => c.kind === ts.SyntaxKind.ExclamationToken);
      if (bang) {
        push(bang.getStart(sf), bang.end);
      } else {
        push(node.expression.end, node.end);
      }
    }
    if (
      (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node)) &&
      node.exclamationToken
    ) {
      const t = node.exclamationToken;
      push(t.getStart(sf), t.end);
    }
    // Optional-method `?`: erased at compile time like the `?` in `x?: T`,
    // but it sits before the parameter list so the type-introducer run in
    // `typeNodeStart` can't reach it — tint the token itself.
    if (ts.isMethodDeclaration(node) && node.questionToken) {
      const t = node.questionToken;
      push(t.getStart(sf), t.end);
    }

    node.forEachChild(visit);
  };

  sf.forEachChild(visit);
  const merged = mergeRanges(text, ranges);
  return subtractRanges(merged, collectCommentRanges(sf));
}

const COMMENT_RE = /\/\/[^\n\r]*|\/\*[\s\S]*?\*\//g;

/**
 * Collect every comment range in the file. Comments are trivia, so they are
 * found by scanning the leading-trivia region `[pos, getStart())` of every
 * leaf token — regions the real parser already proved contain only
 * whitespace and comments. This avoids the false positives a standalone
 * scanner produces for `//` or `/*` inside regex literals, strings, or JSX
 * text. `/** ... *\/` JSDoc nodes are AST nodes, not trivia, so they are
 * collected explicitly.
 *
 * Each comment range is extended backwards over same-line spaces/tabs so
 * the gap between code and comment (`code; // note`) stays unhighlighted.
 */
function collectCommentRanges(sf: ts.SourceFile): SourceRange[] {
  const text = sf.text;
  const comments: SourceRange[] = [];
  const seen = new Set<number>();

  const addComment = (start: number, end: number): void => {
    while (start > 0 && (text[start - 1] === " " || text[start - 1] === "\t")) {
      start--;
    }
    if (end > start && !seen.has(start)) {
      seen.add(start);
      comments.push({ start, end });
    }
  };

  const scanTrivia = (from: number, to: number): void => {
    if (to <= from) return;
    const region = text.slice(from, to);
    COMMENT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = COMMENT_RE.exec(region)) !== null) {
      addComment(from + m.index, from + m.index + m[0].length);
    }
  };

  const walk = (children: readonly ts.Node[]): void => {
    for (const child of children) {
      if (child.kind === ts.SyntaxKind.JSDocComment) {
        scanTrivia(child.pos, child.getStart(sf));
        addComment(child.getStart(sf), child.end);
        continue;
      }
      const kids = child.getChildren(sf);
      if (kids.length === 0) {
        scanTrivia(child.pos, child.getStart(sf));
      } else {
        walk(kids);
      }
    }
  };
  walk(sf.getChildren(sf));

  return comments.sort((a, b) => a.start - b.start);
}

/** Subtract `cut` ranges from each range in `base` (both sorted, disjoint). */
function subtractRanges(
  base: SourceRange[],
  cut: SourceRange[],
): SourceRange[] {
  if (cut.length === 0) return base;
  const out: SourceRange[] = [];
  for (const r of base) {
    let cursor = r.start;
    for (const c of cut) {
      if (c.end <= cursor) continue;
      if (c.start >= r.end) break;
      if (c.start > cursor) {
        out.push({ start: cursor, end: Math.min(c.start, r.end) });
      }
      cursor = Math.max(cursor, c.end);
      if (cursor >= r.end) break;
    }
    if (cursor < r.end) out.push({ start: cursor, end: r.end });
  }
  return out.filter((r) => r.end > r.start);
}

/**
 * Merge overlapping ranges, and ranges separated only by whitespace/commas
 * (e.g. the `, ` between two type arguments in `foo<A, B>`), so decorations
 * never overlap and type-argument lists read as one continuous region.
 */
function mergeRanges(text: string, ranges: SourceRange[]): SourceRange[] {
  if (ranges.length === 0) return [];
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: SourceRange[] = [];
  let cur = { ...ranges[0]! };
  for (let i = 1; i < ranges.length; i++) {
    const r = ranges[i]!;
    const onlyTriviaGap =
      r.start > cur.end && /^[\s,]*$/.test(text.slice(cur.end, r.start));
    if (r.start <= cur.end || onlyTriviaGap) {
      cur.end = Math.max(cur.end, r.end);
    } else {
      merged.push(cur);
      cur = { ...r };
    }
  }
  merged.push(cur);
  return merged;
}
