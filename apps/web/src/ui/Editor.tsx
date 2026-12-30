import { useRef, useEffect } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { compile, edit, get, useSim, configure } from "../engine/store";

Object.assign(self, {
  MonacoEnvironment: { getWorker: () => new EditorWorker() },
});
monaco.languages.register({ id: "rv32" });
monaco.languages.setMonarchTokensProvider("rv32", {
  ignoreCase: true,
  tokenizer: {
    root: [
      [/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/, "string"],
      [/\.[a-z0-9]+|%(?:hi|lo)\b/, "directive"],
      [/#.*|;.*|\/\/.*/, "comment"],
      [/[a-z_.][\w.]*:/, "label"],
      [/\b(x\d+|zero|ra|sp|gp|tp|fp|[tsa]\d+)\b/, "register"],
      [/-?(0x[\da-f]+|0b[01]+|\d+)/, "number"],
      [/[a-z]+/, "keyword"],
    ],
  },
});
monaco.editor.defineTheme("silicon", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "comment", foreground: "748599" },
    { token: "keyword", foreground: "C3A2FF", fontStyle: "bold" },
    { token: "register", foreground: "70CBFF" },
    { token: "number", foreground: "F9BB78" },
    { token: "directive", foreground: "84B7FF" },
    { token: "string", foreground: "B8D98B" },
    { token: "label", foreground: "4de7c2" },
  ],
  colors: {
    "editor.background": "#0b1018",
    "editor.foreground": "#b4c5d8",
    "editorLineNumber.foreground": "#5e7086",
    "editorLineNumber.activeForeground": "#9fb3c7",
    "editorCursor.foreground": "#4de7c2",
    "editor.selectionBackground": "#265473",
    "editorGutter.background": "#0b1018",
  },
});
export default function Editor() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const instance = monaco.editor.create(host.current!, {
      value: get().source,
      language: "rv32",
      theme: "silicon",
      automaticLayout: true,
      fontFamily: "IBM Plex Mono, monospace",
      fontSize: 13,
      lineHeight: 23,
      minimap: { enabled: false },
      lineNumbersMinChars: 2,
      lineDecorationsWidth: 14,
      scrollBeyondLastLine: false,
      glyphMargin: true,
      folding: false,
      renderLineHighlight: "none",
      overviewRulerLanes: 0,
      hideCursorInOverviewRuler: true,
      padding: { top: 10, bottom: 10 },
      contextmenu: true,
      guides: { indentation: false },
      scrollbar: {
        verticalScrollbarSize: 5,
        horizontalScrollbarSize: 5,
        alwaysConsumeMouseWheel: false,
      },
    });
    instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, compile);
    const marks = instance.createDecorationsCollection();
    let lastError = "";
    const sync = () => {
      const s = get();
      if (instance.getValue() !== s.source) instance.setValue(s.source);
      const row = s.listing[s.cursor / 4];
      const fault = Number(s.error.match(/Line (\d+)/)?.[1]);
      const position = fault || row?.line;
      if (lastError !== s.error) {
        lastError = s.error;
        const model = instance.getModel()!;
        monaco.editor.setModelMarkers(
          model,
          "rv32",
          s.error && position
            ? [
                {
                  message: s.error,
                  severity: monaco.MarkerSeverity.Error,
                  startLineNumber: position,
                  endLineNumber: position,
                  startColumn:
                    model.getLineFirstNonWhitespaceColumn(position) || 1,
                  endColumn: model.getLineMaxColumn(position),
                },
              ]
            : [],
        );
      }
      const range = (n: number) => new monaco.Range(n, 1, n, 1);
      const decorations: monaco.editor.IModelDeltaDecoration[] = s.breaks.map(
        (n) => ({
          range: range(n),
          options: { glyphMarginClassName: "breakpoint" },
        }),
      );
      if (position) {
        decorations.push({
          range: range(position),
          options: {
            isWholeLine: true,
            className: s.error ? "faultLine" : "pcLine",
            linesDecorationsClassName: "pointerLine",
          },
        });
        instance.revealLineInCenterIfOutsideViewport(position);
      }
      marks.set(decorations);
    };
    instance.onDidChangeModelContent(() => edit(instance.getValue()));
    instance.onMouseDown((e) => {
      if (
        e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        e.target.type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
      )
        return;
      const n = e.target.position?.lineNumber,
        b = get().breaks;
      if (n)
        configure({
          breaks: b.includes(n) ? b.filter((v) => v !== n) : [...b, n],
        });
    });
    sync();
    const unsub = useSim.subscribe((s, p) => {
      if (
        p.listing !== s.listing ||
        s.source !== p.source ||
        p.cursor !== s.cursor ||
        p.breaks !== s.breaks ||
        p.error !== s.error
      )
        sync();
    });
    return () => {
      unsub();
      instance.getModel()?.dispose();
      instance.dispose();
    };
  }, []);
  return <div className="editor" ref={host} />;
}
