import React, { useState } from "react";

export function DataChart({ chart, onSelectBar }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const maxValue = Math.max(...chart.data.map((d) => d.value), 1);
  const totalValue = chart.data.reduce((sum, d) => sum + d.value, 0) || 1;
  const activeItem = hoveredIndex !== null ? chart.data[hoveredIndex] : null;

  return (
    <article className="card" aria-label={chart.title}>
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 8,
          minHeight: 38,
        }}
      >
        <div>
          <h4 style={{ fontSize: 14.5, fontWeight: 650 }}>{chart.title}</h4>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {activeItem
              ? `${activeItem.label}: ${activeItem.value.toLocaleString()} (${(
                  (activeItem.value / totalValue) *
                  100
                ).toFixed(1)}%)`
              : chart.subtitle}
          </p>
        </div>
        {activeItem && onSelectBar && chart.column ? (
          <span className="badge badge--accent" style={{ flexShrink: 0 }}>
            Click to ask
          </span>
        ) : null}
      </div>

      <div className="chart-bars">
        {chart.data.map((item, idx) => {
          const pct = Math.max(2, Math.round((item.value / maxValue) * 100));
          const isHovered = hoveredIndex === idx;
          const clickable = Boolean(onSelectBar && chart.column);
          return (
            <div
              className={`chart-row ${clickable ? "chart-row--interactive" : ""} ${
                isHovered ? "chart-row--hovered" : ""
              }`}
              key={item.label}
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => {
                if (clickable) onSelectBar(chart.column, item);
              }}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              onKeyDown={(e) => {
                if (clickable && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onSelectBar(chart.column, item);
                }
              }}
              title={
                clickable
                  ? `${item.label}: ${item.value.toLocaleString()} — click to explore in Ask Questions`
                  : `${item.label}: ${item.value.toLocaleString()}`
              }
            >
              <span className="chart-label">{item.label}</span>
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
