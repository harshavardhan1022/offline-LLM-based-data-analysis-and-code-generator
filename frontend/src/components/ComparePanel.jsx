import React, { useState } from "react";
import { IconAlert, IconCompare } from "./Icons";
import { apiRequest } from "../lib/api";

export function ComparePanel({ datasets, activeDatasetId }) {
  const [baseId, setBaseId] = useState(activeDatasetId || datasets[0]?.id || "");
  const [targetId, setTargetId] = useState(datasets[1]?.id || datasets[0]?.id || "");
  const [keyColumn, setKeyColumn] = useState("");
  const [comparison, setComparison] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const baseDs = datasets.find((d) => String(d.id) === String(baseId));
  const commonCandidateCols = baseDs?.columns?.map((c) => c.name) || [];

  const handleCompare = async (event) => {
    event.preventDefault();
    if (!baseId || !targetId) return;
    setError("");
    setLoading(true);
    try {
      const data = await apiRequest("/api/datasets/compare", {
        method: "POST",
        body: {
          base_dataset_id: Number(baseId),
          target_dataset_id: Number(targetId),
          key_column: keyColumn || null,
        },
      });
      setComparison(data.comparison);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (datasets.length < 2) {
    return (
      <section className="empty-state anim-panel">
        <h3>Upload or create at least two datasets to compare</h3>
        <p>
          For example, upload a newer version of a spreadsheet or save a cleaned copy in Clean Data,
          then compare the two versions here.
        </p>
      </section>
    );
  }

  return (
    <div className="stack-lg anim-panel">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Compare two datasets</h2>
            <p className="card-subtitle">
              Inspect added or removed rows, column changes, cell differences, and summary statistics shifts.
            </p>
          </div>
        </div>

        <form className="form-stack" onSubmit={handleCompare}>
          <div className="two-col">
            <div className="field">
              <label htmlFor="cmp-base">Base dataset (before)</label>
              <select
                id="cmp-base"
                className="select"
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.original_filename} ({d.row_count} rows)
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cmp-target">Target dataset (after)</label>
              <select
                id="cmp-target"
                className="select"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.original_filename} ({d.row_count} rows)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field" style={{ maxWidth: 340 }}>
            <label htmlFor="cmp-key">Key / ID column (optional, for changed-value tracking)</label>
            <select
              id="cmp-key"
              className="select"
              value={keyColumn}
              onChange={(e) => setKeyColumn(e.target.value)}
            >
              <option value="">Compare by full row</option>
              {commonCandidateCols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {error ? (
            <div className="banner banner--error" role="alert">
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <IconCompare size={15} />
              <span>{loading ? "Comparing..." : "Compare datasets"}</span>
            </button>
          </div>
        </form>
      </section>

      {comparison ? (
        <div className="stack-lg anim-panel">
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Row count change</div>
              <div className="kpi-value">
                {comparison.summary.base_rows} → {comparison.summary.target_rows}
              </div>
              <div className="kpi-note">
                Delta: {comparison.summary.row_delta >= 0 ? `+${comparison.summary.row_delta}` : comparison.summary.row_delta}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Added rows</div>
              <div className="kpi-value">{comparison.summary.added_row_count}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Missing / removed rows</div>
              <div className="kpi-value">{comparison.summary.removed_row_count}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Changed rows (by key)</div>
              <div className="kpi-value">{comparison.summary.changed_row_count}</div>
            </div>
          </section>

          {comparison.stat_shifts.length > 0 ? (
            <section className="card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>Summary statistics shifts</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Column</th>
                      <th>Base mean</th>
                      <th>Target mean</th>
                      <th>Mean shift</th>
                      <th>Base median</th>
                      <th>Target median</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.stat_shifts.map((s) => (
                      <tr key={s.column}>
                        <td className="mono" style={{ fontWeight: 600 }}>{s.column}</td>
                        <td>{s.base_mean ?? "—"}</td>
                        <td>{s.target_mean ?? "—"}</td>
                        <td className="mono">
                          {s.mean_delta !== null
                            ? s.mean_delta >= 0
                              ? `+${s.mean_delta}`
                              : s.mean_delta
                            : "—"}
                        </td>
                        <td>{s.base_median ?? "—"}</td>
                        <td>{s.target_median ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {comparison.changed_values_sample.length > 0 ? (
            <section className="card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>Sample changed values</h3>
              <div className="stack-md">
                {comparison.changed_values_sample.map((entry) => (
                  <div key={entry.key} className="card" style={{ background: "var(--surface-elevated)", padding: 12 }}>
                    <strong className="mono" style={{ fontSize: 13 }}>Key: {entry.key}</strong>
                    <ul style={{ margin: "6px 0 0 18px", fontSize: 13 }}>
                      {entry.changes.map((ch, idx) => (
                        <li key={idx}>
                          <span className="mono">{ch.column}</span>: {String(ch.before)} → <strong>{String(ch.after)}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
