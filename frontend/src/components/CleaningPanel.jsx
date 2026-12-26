import React, { useEffect, useState } from "react";
import { IconAlert, IconCheck, IconClean, IconRefresh } from "./Icons";
import { apiRequest } from "../lib/api";

export function CleaningPanel({ dataset, onCleanedDatasetCreated, notify }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [useAltMap, setUseAltMap] = useState({});
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [cleanedName, setCleanedName] = useState("");
  const [error, setError] = useState("");

  const loadSuggestions = async () => {
    if (!dataset) return;
    setLoading(true);
    setError("");
    setPreview(null);
    try {
      const data = await apiRequest(`/api/datasets/${dataset.id}/cleaning-suggestions`);
      setSuggestions(data.suggestions);
      setSelectedIds(new Set(data.suggestions.map((s) => s.id)));
      setUseAltMap({});
      const stem = dataset.original_filename.replace(/\.[^.]+$/, "");
      setCleanedName(`${stem}_cleaned.csv`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuggestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset?.id]);

  const buildActions = () =>
    suggestions
      .filter((s) => selectedIds.has(s.id))
      .map((s) => {
        if (useAltMap[s.id] && s.alternatives?.length) {
          return {
            action: s.alternatives[0].action,
            column: s.alternatives[0].column,
          };
        }
        return s.recommended_action;
      });

  const handlePreview = async () => {
    const actions = buildActions();
    if (!actions.length) {
      setError("Select at least one cleaning step to preview.");
      return;
    }
    setError("");
    setPreviewing(true);
    try {
      const data = await apiRequest(`/api/datasets/${dataset.id}/cleaning-preview`, {
        method: "POST",
        body: { actions },
      });
      setPreview(data.preview);
    } catch (err) {
      setError(err.message);
    } finally {
      setPreviewing(false);
    }
  };

  const handleApply = async () => {
    const actions = buildActions();
    if (!actions.length) {
      setError("Select at least one cleaning step to apply.");
      return;
    }
    setError("");
    setApplying(true);
    try {
      const data = await apiRequest(`/api/datasets/${dataset.id}/cleaning-apply`, {
        method: "POST",
        body: { actions, new_name: cleanedName.trim() || undefined },
      });
      notify(`Created cleaned copy "${data.dataset.original_filename}". Original preserved.`, "success");
      onCleanedDatasetCreated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="stack-lg anim-panel">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Data cleaning suggestions for {dataset.original_filename}</h2>
            <p className="card-subtitle">
              Preview proposed fixes before applying. Your original uploaded dataset is never modified—cleaning saves a new copy.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadSuggestions}>
            <IconRefresh size={14} />
            <span>Rescan</span>
          </button>
        </div>

        {error ? (
          <div className="banner banner--error" role="alert" style={{ marginBottom: 14 }}>
            <IconAlert size={16} />
            <span>{error}</span>
          </div>
        ) : null}

        {loading ? (
          <p className="muted">Scanning dataset for duplicates, missing cells, inconsistent text, and outliers...</p>
        ) : suggestions.length === 0 ? (
          <div className="banner banner--success">
            <IconCheck size={16} />
            <span>No duplicate rows, missing cells, inconsistent categories, or unusual IQR outliers were detected.</span>
          </div>
        ) : (
          <div className="stack-md">
            {suggestions.map((item) => {
              const checked = selectedIds.has(item.id);
              const usingAlt = Boolean(useAltMap[item.id]);
              return (
                <div
                  key={item.id}
                  className="card"
                  style={{ background: "var(--surface-elevated)", padding: 14 }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <label className="checkbox-row" style={{ flex: 1 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) next.add(item.id);
                          else next.delete(item.id);
                          setSelectedIds(next);
                          setPreview(null);
                        }}
                      />
                      <span>
                        <strong>{item.title}</strong>
                        <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                          {item.description}
                        </div>
                      </span>
                    </label>
                    <span
                      className={`badge ${
                        item.severity === "high"
                          ? "badge--danger"
                          : item.severity === "medium"
                          ? "badge--warning"
                          : ""
                      }`}
                    >
                      {item.category.replace("_", " ")}
                    </span>
                  </div>

                  {checked && item.alternatives?.length > 0 ? (
                    <div style={{ marginTop: 8, paddingLeft: 26 }}>
                      <label className="checkbox-row" style={{ fontSize: 12.5 }}>
                        <input
                          type="checkbox"
                          checked={usingAlt}
                          onChange={(e) => {
                            setUseAltMap((prev) => ({ ...prev, [item.id]: e.target.checked }));
                            setPreview(null);
                          }}
                        />
                        <span>Instead: {item.alternatives[0].label}</span>
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}

            <div style={{ display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap", paddingTop: 6 }}>
              <div className="field" style={{ flex: "1 1 240px" }}>
                <label htmlFor="cleaned-name">New cleaned dataset name</label>
                <input
                  id="cleaned-name"
                  className="input"
                  value={cleanedName}
                  onChange={(e) => setCleanedName(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePreview}
                disabled={previewing || selectedIds.size === 0}
              >
                {previewing ? "Previewing..." : "Preview changes"}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleApply}
                disabled={applying || selectedIds.size === 0}
              >
                <IconClean size={15} />
                <span>{applying ? "Saving copy..." : "Apply & save new copy"}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {preview ? (
        <section className="card anim-panel">
          <div className="card-header">
            <div>
              <h3 className="card-title">Cleaning preview</h3>
              <p className="card-subtitle">Comparison before and after applying your selected fixes.</p>
            </div>
          </div>

          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Rows</div>
              <div className="kpi-value">
                {preview.before.row_count.toLocaleString()} → {preview.after.row_count.toLocaleString()}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Missing cells</div>
              <div className="kpi-value">
                {preview.before.missing_cell_count.toLocaleString()} → {preview.after.missing_cell_count.toLocaleString()}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Duplicate rows</div>
              <div className="kpi-value">
                {preview.before.duplicate_rows.toLocaleString()} → {preview.after.duplicate_rows.toLocaleString()}
              </div>
            </div>
          </div>

          {preview.applied_notes.length > 0 ? (
            <ul style={{ margin: "0 0 16px 18px", fontSize: 13.5, color: "var(--text-secondary)" }}>
              {preview.applied_notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : null}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {preview.preview_columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.preview_rows.slice(0, 10).map((row, idx) => (
                  <tr key={idx}>
                    {preview.preview_columns.map((c) => (
                      <td key={c} className="mono" style={{ fontSize: 12.5 }}>
                        {row[c] === null || row[c] === undefined ? "null" : String(row[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
