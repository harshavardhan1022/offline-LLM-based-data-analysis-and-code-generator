import React, { useEffect, useRef, useState } from "react";
import { IconAlert, IconCheck, IconCopy, IconDownload, IconPlay } from "./Icons";
import { apiRequest } from "../lib/api";

export function CodeViewer({
  code,
  language = "python",
  analysisId,
  datasetId,
  filenameHint = "analysis",
}) {
  const [copied, setCopied] = useState(false);
  const [confirmRunOpen, setConfirmRunOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [runError, setRunError] = useState("");
  const anchorRef = useRef(null);

  const canRun = language === "python" && Boolean(datasetId);

  useEffect(() => {
    if (!confirmRunOpen) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setConfirmRunOpen(false);
    };
    const onPointerDown = (event) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target)) {
        setConfirmRunOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [confirmRunOpen]);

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

  const handleExecute = async () => {
    setConfirmRunOpen(false);
    setRunError("");
    setRunResult(null);
    setRunning(true);
    try {
      const data = await apiRequest("/api/analysis/run-code", {
        method: "POST",
        body: {
          dataset_id: datasetId,
          code,
          analysis_id: analysisId || undefined,
        },
      });
      setRunResult(data.execution);
    } catch (err) {
      setRunError(err.message);
    } finally {
      setRunning(false);
    }
  };

  const hasSideOutput = Boolean(runResult || runError);

  return (
    <div className={hasSideOutput ? "code-workbench--split" : "stack-md"}>
      <div className="code-box" style={{ overflow: "visible" }}>
        <div className="code-toolbar" style={{ borderRadius: "var(--radius-md) var(--radius-md) 0 0" }}>
          <span className="badge badge--accent">
            {language === "sql" ? "SQL" : "Python"} ·{" "}
            {canRun ? "Sandboxed runner available" : "Review only"}
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {canRun ? (
              <div className="code-run-anchor" ref={anchorRef}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  aria-expanded={confirmRunOpen}
                  aria-haspopup="dialog"
                  onClick={() => setConfirmRunOpen((prev) => !prev)}
                  disabled={running}
                >
                  {running ? <span className="spinner" aria-hidden="true" /> : <IconPlay size={14} />}
                  <span>{running ? "Running..." : "Run code"}</span>
                </button>

                {confirmRunOpen ? (
                  <div
                    className="run-popover anim-panel"
                    role="dialog"
                    aria-labelledby="run-popover-title"
                  >
                    <h4 id="run-popover-title">Run this Python code?</h4>
                    <p>
                      Runs locally in a restricted sandbox against your active dataset (60-second
                      limit, no file writing, network, or shell access).
                    </p>
                    <div className="run-popover-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setConfirmRunOpen(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={handleExecute}
                      >
                        Run in sandbox
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
              {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleLocalDownload}>
              <IconDownload size={14} />
              <span>Download .{language === "sql" ? "sql" : "py"}</span>
            </button>
          </div>
        </div>
        <pre className="code-pre" style={{ borderRadius: "0 0 var(--radius-md) var(--radius-md)" }}>
          <code>{code}</code>
        </pre>
      </div>

      {hasSideOutput ? (
        <div className="stack-md">
          {runError ? (
            <div className="banner banner--error anim-panel" role="alert">
              <IconAlert size={16} />
              <span>{runError}</span>
            </div>
          ) : null}

          {runResult ? (
            <div className="code-output anim-panel">
              <div className="code-toolbar">
                <span className={`badge ${runResult.ok ? "badge--success" : "badge--danger"}`}>
                  {runResult.ok ? "Finished" : "Error"} · {(runResult.duration_ms / 1000).toFixed(2)}s
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setRunResult(null)}
                >
                  Clear output
                </button>
              </div>

              {runResult.ok ? (
                <div className="banner banner--success" role="status" style={{ margin: 12 }}>
                  <IconCheck size={16} />
                  <span>It was successfully executed.</span>
                </div>
              ) : null}

              {runResult.error_message ? (
                <div className="banner banner--error" role="alert" style={{ margin: 12 }}>
                  <IconAlert size={16} />
                  <span>{runResult.error_message}</span>
                </div>
              ) : null}

              {runResult.stdout ? (
                <div style={{ padding: runResult.ok ? "0 14px 14px" : 14 }}>
                  <div className="muted" style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Output
                  </div>
                  <pre className="code-pre" style={{ padding: 12, borderRadius: 8, background: "var(--surface)", maxHeight: 420 }}>
                    <code>{runResult.stdout}</code>
                  </pre>
                </div>
              ) : null}

              {runResult.stderr ? (
                <div style={{ padding: "0 14px 14px" }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--danger)", marginBottom: 6 }}>
                    Error details
                  </div>
                  <pre className="code-pre" style={{ padding: 12, borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger)" }}>
                    <code>{runResult.stderr}</code>
                  </pre>
                </div>
              ) : null}

              {runResult.charts && runResult.charts.length > 0 ? (
                <div style={{ padding: "0 14px 14px" }}>
                  <div className="muted" style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                    Generated chart{runResult.charts.length > 1 ? "s" : ""}
                  </div>
                  <div className="stack-md">
                    {runResult.charts.map((src, idx) => (
                      <img
                        key={idx}
                        src={src}
                        alt={`Generated analysis chart ${idx + 1}`}
                        style={{
                          width: "100%",
                          maxWidth: 760,
                          borderRadius: 10,
                          border: "1px solid var(--border)",
                          background: "#ffffff",
                        }}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {runResult.ok && !runResult.stdout && (!runResult.charts || runResult.charts.length === 0) ? (
                <p className="muted" style={{ padding: "0 14px 14px", fontSize: 13.5 }}>
                  No printed output or charts were produced.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
