import React from "react";
import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";
self.MonacoEnvironment = { getWorker: () => new Worker() };
loader.config({ monaco });
export default function Python(props) {
  return (
    <Editor
      language="python"
      theme={document.body.className === "dark" ? "vs-dark" : "vs"}
      options={{
        fontSize: 14,
        minimap: { enabled: false },
        automaticLayout: true,
        scrollBeyondLastLine: false,
        padding: { top: 14 },
        wordWrap: "on",
      }}
      {...props}
    />
  );
}
