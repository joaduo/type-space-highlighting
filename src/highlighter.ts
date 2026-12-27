import * as vscode from "vscode";
import type { SourceRange } from "./typeRanges";
import {
  SECTION,
  MAX_DOCUMENT_CHARS,
  camouflagePercent,
  computeGroupedRanges,
  ensureDecorationTypes,
  isHighlightableDocument,
  isLightTheme,
  renderToEditor,
  resetDecorationTypes,
} from "./decorations";

const DEBOUNCE_MS = 150;

const EMPTY_RANGES = new Map<string, SourceRange[]>();

/**
 * Cached analysis of one document. The result is keyed by the inputs that can
 * change it: the document version (incremented by VS Code on every content
 * change), the camouflage mode and the language id. Settings colors and
 * percentages never affect ranges, so they are not part of this key.
 */
interface DocState {
  version: number;
  camo: boolean;
  languageId: string;
  result: Map<string, SourceRange[]>;
}

/**
 * Applies type-space highlighting to visible editors, recomputing ranges only
 * when the document content, camouflage mode or language actually changed.
 */
export class TypeSpaceHighlighter implements vscode.Disposable {
  private readonly states = new Map<string, DocState>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(context: vscode.ExtensionContext) {
    context.subscriptions.push(
      vscode.workspace.onDidChangeTextDocument((e) => this.onDocumentChange(e)),
      vscode.workspace.onDidOpenTextDocument((doc) => this.onDocumentOpen(doc)),
      vscode.workspace.onDidCloseTextDocument((doc) => this.onDocumentClose(doc)),
      vscode.window.onDidChangeVisibleTextEditors((editors) => {
        for (const editor of editors) this.apply(editor);
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) this.apply(editor);
      }),
      vscode.window.onDidChangeActiveColorTheme(() => this.refreshAll()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration(SECTION)) {
          resetDecorationTypes();
          this.refreshAll();
        }
      }),
    );
    this.refreshAll();
  }

  apply(editor: vscode.TextEditor): void {
    const doc = editor.document;
    const enabled = vscode.workspace
      .getConfiguration(SECTION)
      .get<boolean>("enabled", true);
    const decoTypes = ensureDecorationTypes(isLightTheme());

    if (!enabled || !isHighlightableDocument(doc)) {
      renderToEditor(editor, EMPTY_RANGES, decoTypes);
      return;
    }

    const uri = doc.uri.toString();
    const camo = camouflagePercent() > 0;
    let state = this.states.get(uri);
    if (
      !state ||
      state.version !== doc.version ||
      state.camo !== camo ||
      state.languageId !== doc.languageId
    ) {
      const text = doc.getText();
      const result =
        text.length <= MAX_DOCUMENT_CHARS
          ? computeGroupedRanges(text, doc.fileName, camo)
          : new Map<string, SourceRange[]>();
      state = {
        version: doc.version,
        camo,
        languageId: doc.languageId,
        result,
      };
      this.states.set(uri, state);
    }
    renderToEditor(editor, state.result, decoTypes);
  }

  refreshAll(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      this.apply(editor);
    }
  }

  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.states.clear();
    resetDecorationTypes();
  }

  private onDocumentChange(e: vscode.TextDocumentChangeEvent): void {
    const doc = e.document;
    if (!isHighlightableDocument(doc)) return;
    const uri = doc.uri.toString();
    if (!this.hasVisibleEditor(uri)) return;
    this.schedule(uri);
  }

  private onDocumentOpen(doc: vscode.TextDocument): void {
    if (!isHighlightableDocument(doc)) return;
    const uri = doc.uri.toString();
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uri) this.apply(editor);
    }
  }

  private onDocumentClose(doc: vscode.TextDocument): void {
    const uri = doc.uri.toString();
    const timer = this.timers.get(uri);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(uri);
    }
    this.states.delete(uri);
  }

  private hasVisibleEditor(uri: string): boolean {
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document.uri.toString() === uri) return true;
    }
    return false;
  }

  private schedule(uri: string): void {
    const existing = this.timers.get(uri);
    if (existing !== undefined) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.timers.delete(uri);
      for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document.uri.toString() === uri) this.apply(editor);
      }
    }, DEBOUNCE_MS);
    this.timers.set(uri, timer);
  }
}
