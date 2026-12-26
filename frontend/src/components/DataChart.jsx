import React from "react";

export function DataChart({ chart }) {
  const maxValue = Math.max(...chart.data.map((d) => d.value), 1);
  return (
    <article className="card" aria-label={chart.title}>
      <h4 style={{ fontSize: 14.5, fontWeight: 650 }}>{chart.title}</h4>
      <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
        {chart.subtitle}
      </p>
      <div className="chart-bars">
        {chart.data.map((item) => {
          const pct = Math.max(2, Math.round((item.value / maxValue) * 100));
          return (
            <div className="chart-row" key={item.label}>
              <span className="chart-label" title={item.label}>
                {item.label}
              </span>
              <div className="chart-track" role="img" aria-label={`${item.label}: ${item.value}`}>
                <div className="chart-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="chart-value">{item.value.toLocaleString()}</span>
            </div>
          );
        })}
      </div>
    </article>
  );
}
