import React, { useEffect, useState } from "react";
import { IconAlert, IconSliders } from "./Icons";
import { apiRequest } from "../lib/api";

export function ExplorePanel({ dataset, profile, projects = [], onSaveChartToProject, notify }) {
  const columns = profile?.columns || [];
  const numericCols = columns.filter((c) => c.kind === "numeric");
  const [chartType, setChartType] = useState("bar");
  const [xColumn, setXColumn] = useState(columns[0]?.name || "");
  const [yColumn, setYColumn] = useState(numericCols[0]?.name || "");
  const [aggregation, setAggregation] = useState(numericCols.length ? "sum" : "count");
  const [filterCol, setFilterCol] = useState("");
  const [filterOp, setFilterOp] = useState("contains");
  const [filterVal, setFilterVal] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [targetProjectId, setTargetProjectId] = useState("");

  useEffect(() => {
    if (columns.length > 0 && !columns.some((c) => c.name === xColumn)) {
      setXColumn(columns[0].name);
    }
    if (numericCols.length > 0 && !numericCols.some((c) => c.name === yColumn)) {
      setYColumn(numericCols[0].name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset?.id]);

  const runExplore = async (event) => {
    if (event) event.preventDefault();
    if (!xColumn) return;
    setError("");
    setLoading(true);
    try {
      const filters = filterCol
        ? [{ column: filterCol, operator: filterOp, value: filterVal }]
        : [];
      const data = await apiRequest(`/api/datasets/${dataset.id}/explore`, {
        method: "POST",
        body: {
          chart_type: chartType,
          x_column: xColumn,
          y_column: chartType === "histogram" ? null : yColumn || null,
          aggregation: chartType === "histogram" ? "count" : aggregation,
          filters,
          limit: 15,
        },
      });
      setResult(data.exploration);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (dataset?.id && xColumn) {
      runExplore();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset?.id]);

  const renderChart = () => {
    if (!result || !result.points || result.points.length === 0) {
      return <p className="muted">No matching data points for the selected filters and columns.</p>;
    }
    const pts = result.points;
    const maxVal = Math.max(...pts.map((p) => Number(p.value) || 0), 1);

    if (result.chart_type === "scatter") {
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs) || minX + 1;
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys) || minY + 1;
      return (
        <svg viewBox="0 0 560 260" style={{ width: "100%", maxHeight: 280 }} role="img" aria-label="Scatter plot">
          <line x1="44" y1="226" x2="536" y2="226" stroke="var(--border-strong)" strokeWidth="1" />
          <line x1="44" y1="20" x2="44" y2="226" stroke="var(--border-strong)" strokeWidth="1" />
          {pts.map((p, i) => {
            const cx = 48 + ((p.x - minX) / (maxX - minX || 1)) * 480;
            const cy = 220 - ((p.y - minY) / (maxY - minY || 1)) * 190;
            return (
              <circle key={i} cx={cx} cy={cy} r="4.5" fill="var(--chart-bar)" opacity="0.82">
                <title>{`(${p.x}, ${p.y})`}</title>
              </circle>
            );
          })}
        </svg>
      );
    }

    if (result.chart_type === "line") {
      const w = 560;
      const h = 240;
      const coords = pts.map((p, i) => {
        const x = pts.length === 1 ? w / 2 : 44 + (i / (pts.length - 1)) * (w - 72);
        const y = h - 30 - ((Number(p.value) || 0) / maxVal) * (h - 56);
        return { x, y, label: p.label, value: p.value };
      });
      const poly = coords.map((c) => `${c.x},${c.y}`).join(" ");
      return (
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", maxHeight: 260 }} role="img" aria-label="Line chart">
          <line x1="40" y1={h - 30} x2={w - 20} y2={h - 30} stroke="var(--border-strong)" strokeWidth="1" />
          <polyline fill="none" stroke="var(--chart-bar)" strokeWidth="2.5" points={poly} />
          {coords.map((c, i) => (
            <circle key={i} cx={c.x} cy={c.y} r="4" fill="var(--chart-bar)">
              <title>{`${c.label}: ${c.value}`}</title>
            </circle>
          ))}
        </svg>
      );
    }

    // bar, horizontal_bar, histogram
    return (
      <div className="chart-bars">
        {pts.map((item) => {
          const pct = Math.max(2, Math.round(((Number(item.value) || 0) / maxVal) * 100));
          return (
            <div className="chart-row" key={item.label}>
              <span className="chart-label" title={item.label}>
                {item.label}
              </span>
              <div className="chart-track">
                <div className="chart-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="chart-value">{Number(item.value).toLocaleString()}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="stack-lg anim-panel">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Interactive visual explorer</h2>
            <p className="card-subtitle">
              Filter rows, pick columns, and switch chart types without writing code.
            </p>
          </div>
        </div>

        <form className="form-stack" onSubmit={runExplore}>
          <div className="two-col">
            <div className="field">
              <label htmlFor="exp-chart-type">Chart type</label>
              <select
                id="exp-chart-type"
                className="select"
                value={chartType}
                onChange={(e) => setChartType(e.target.value)}
              >
                <option value="bar">Bar chart</option>
                <option value="histogram">Histogram (numeric)</option>
                <option value="line">Line chart</option>
                <option value="scatter">Scatter plot (numeric X & Y)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="exp-x-col">X / Group column</label>
              <select
                id="exp-x-col"
                className="select"
                value={xColumn}
                onChange={(e) => setXColumn(e.target.value)}
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.kind})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {chartType !== "histogram" ? (
            <div className="two-col">
              <div className="field">
                <label htmlFor="exp-agg">Measure</label>
                <select
                  id="exp-agg"
                  className="select"
                  value={aggregation}
                  onChange={(e) => setAggregation(e.target.value)}
                >
                  <option value="count">Row count</option>
                  <option value="sum">Sum of Y</option>
                  <option value="mean">Average (mean) of Y</option>
                  <option value="median">Median of Y</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="exp-y-col">Y / Value column</label>
                <select
                  id="exp-y-col"
                  className="select"
                  value={yColumn}
                  disabled={aggregation === "count" && chartType !== "scatter"}
                  onChange={(e) => setYColumn(e.target.value)}
                >
                  {numericCols.length === 0 ? (
                    <option value="">No numeric columns</option>
                  ) : (
                    numericCols.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          ) : null}

          <div className="two-col">
            <div className="field">
              <label htmlFor="exp-filter-col">Filter column (optional)</label>
              <select
                id="exp-filter-col"
                className="select"
                value={filterCol}
                onChange={(e) => setFilterCol(e.target.value)}
              >
                <option value="">No filter (all rows)</option>
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {filterCol ? (
              <div className="two-col" style={{ gap: 8 }}>
                <div className="field">
                  <label htmlFor="exp-filter-op">Condition</label>
                  <select
                    id="exp-filter-op"
                    className="select"
                    value={filterOp}
                    onChange={(e) => setFilterOp(e.target.value)}
                  >
                    <option value="contains">Contains</option>
                    <option value="eq">Equals</option>
                    <option value="gt">Greater than</option>
                    <option value="lt">Less than</option>
                    <option value="not_empty">Is not empty</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="exp-filter-val">Value</label>
                  <input
                    id="exp-filter-val"
                    className="input"
                    disabled={filterOp === "not_empty"}
                    value={filterVal}
                    onChange={(e) => setFilterVal(e.target.value)}
                    placeholder="Value..."
                  />
                </div>
              </div>
            ) : null}
          </div>

          {error ? (
            <div className="banner banner--error" role="alert">
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <IconSliders size={15} />
              <span>{loading ? "Updating chart..." : "Update chart"}</span>
            </button>

            {result && projects.length > 0 && onSaveChartToProject ? (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  className="select"
                  aria-label="Select project to save chart"
                  style={{ width: "auto", padding: "7px 10px" }}
                  value={targetProjectId}
                  onChange={(e) => setTargetProjectId(e.target.value)}
                >
                  <option value="">Save chart to project...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {targetProjectId ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const title = `${chartType.toUpperCase()}: ${xColumn}${
                        result.y_column ? ` vs ${result.y_column}` : ""
                      }`;
                      onSaveChartToProject(Number(targetProjectId), {
                        title,
                        subtitle: `${result.filtered_row_count} matching rows`,
                        points: result.points,
                      });
                      setTargetProjectId("");
                    }}
                  >
                    Save chart
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </form>
      </section>

      {result ? (
        <section className="card anim-panel">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                {xColumn} {result.y_column ? `(${aggregation} of ${result.y_column})` : ""}
              </h3>
              <p className="card-subtitle">
                Showing {result.filtered_row_count.toLocaleString()} of {result.total_row_count.toLocaleString()} rows
              </p>
            </div>
          </div>
          {renderChart()}
        </section>
      ) : null}
    </div>
  );
}
