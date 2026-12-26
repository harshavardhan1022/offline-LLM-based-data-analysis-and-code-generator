import React, { useState } from "react";
import { IconCheck, IconCopy, IconDownload } from "./Icons";

export function CodeViewer({ code, language = "python", analysisId, filenameHint = "analysis" }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleLocalDownload = () => {
    if (analysisId) {
      window.location.href = `/api/analysis/${analysisId}/download`;
      return;
    }
    const ext = language === "sql" ? "sql" : "py";
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${filenameHint}.${ext}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="code-box">
      <div className="code-toolbar">
        <span className="badge badge--accent">
          {language === "sql" ? "SQL" : "Python"} · Review only (not executed)
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleLocalDownload}>
            <IconDownload size={14} />
            <span>Download .{language === "sql" ? "sql" : "py"}</span>
          </button>
        </div>
      </div>
      <pre className="code-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}
