"""Exportable HTML and PDF report generators."""

from __future__ import annotations

import html
import io
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, Preformatted, SimpleDocTemplate, Spacer, Table, TableStyle


def build_html_report(
    *,
    title: str,
    generated_at: str,
    dataset: dict[str, Any] | None,
    profile: dict[str, Any] | None,
    analyses: list[dict[str, Any]],
    charts: list[dict[str, Any]],
    notes: str,
    project_name: str | None = None,
) -> str:
    esc = html.escape
    ds_name = esc(dataset["original_filename"]) if dataset else "No dataset attached"

    kpi_html = ""
    if profile:
        kpi_html = f"""
        <div class="kpi-grid">
          <div class="kpi"><div class="label">Rows</div><div class="val">{profile['row_count']:,}</div></div>
          <div class="kpi"><div class="label">Columns</div><div class="val">{profile['column_count']}</div></div>
          <div class="kpi"><div class="label">Missing cells</div><div class="val">{profile['missing_cell_count']:,}</div></div>
          <div class="kpi"><div class="label">Duplicates</div><div class="val">{profile['duplicate_rows']:,}</div></div>
        </div>
        """

    charts_html = ""
    if charts:
        cards = []
        for ch in charts:
            data_items = ch.get("data") or ch.get("points") or []
            max_val = max((float(d.get("value", 0)) for d in data_items), default=1) or 1
            rows_html = "".join(
                f"""
                <div class="bar-row">
                  <span class="bar-lbl">{esc(str(d.get('label', '')))}</span>
                  <div class="bar-track"><div class="bar-fill" style="width:{max(2, int((float(d.get('value', 0))/max_val)*100))}%"></div></div>
                  <span class="bar-val">{esc(str(d.get('value', 0)))}</span>
                </div>
                """
                for d in data_items[:12]
            )
            cards.append(
                f"""
                <div class="card">
                  <h3>{esc(str(ch.get('title', 'Chart')))}</h3>
                  <p class="muted">{esc(str(ch.get('subtitle', '')))}</p>
                  {rows_html}
                </div>
                """
            )
        charts_html = f"<h2>Visual Summary</h2><div class='chart-grid'>{''.join(cards)}</div>"

    findings_html = ""
    if analyses:
        blocks = []
        for a in analyses:
            code_part = (
                f"<pre><code>{esc(a['generated_code'])}</code></pre>"
                if a.get("generated_code")
                else ""
            )
            heading = esc(a.get("title") or a["prompt"])
            blocks.append(
                f"""
                <div class="card">
                  <div class="meta">{esc(a['kind'].upper())} · {esc(a['source'])} · {esc(a['created_at'])}</div>
                  <h3>{heading}</h3>
                  <p class="body">{esc(a['response_text'])}</p>
                  {code_part}
                </div>
                """
            )
        findings_html = f"<h2>Selected Findings &amp; Code</h2>{''.join(blocks)}"

    notes_html = (
        f"<h2>Analyst Notes</h2><div class='card'><p class='body'>{esc(notes)}</p></div>"
        if notes.strip()
        else ""
    )

    project_line = f"<p class='muted'>Project: <strong>{esc(project_name)}</strong></p>" if project_name else ""

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{esc(title)}</title>
  <style>
    body {{
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f6f3ee;
      color: #1c221f;
      margin: 0;
      padding: 32px 20px;
      line-height: 1.55;
    }}
    .wrap {{ max-width: 960px; margin: 0 auto; }}
    header {{ border-bottom: 2px solid #1d5b53; padding-bottom: 16px; margin-bottom: 24px; }}
    h1 {{ margin: 0 0 6px; font-size: 28px; color: #1c221f; }}
    h2 {{ margin: 28px 0 12px; font-size: 19px; color: #1d5b53; }}
    h3 {{ margin: 0 0 6px; font-size: 15.5px; }}
    .muted {{ color: #5c6460; font-size: 13.5px; margin: 2px 0; }}
    .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }}
    .kpi, .card {{ background: #ffffff; border: 1px solid #dfd8cd; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }}
    .kpi .label {{ font-size: 12px; color: #67706b; }}
    .kpi .val {{ font-size: 22px; font-weight: 700; margin-top: 2px; }}
    .chart-grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }}
    .bar-row {{ display: grid; grid-template-columns: 110px 1fr 48px; align-items: center; gap: 8px; font-size: 12.5px; margin-top: 6px; }}
    .bar-lbl {{ overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }}
    .bar-track {{ height: 10px; background: #eee9e1; border-radius: 5px; overflow: hidden; }}
    .bar-fill {{ height: 100%; background: #1d5b53; }}
    .bar-val {{ text-align: right; color: #5c6460; }}
    .meta {{ font-size: 12px; color: #67706b; margin-bottom: 6px; }}
    .body {{ white-space: pre-wrap; margin: 6px 0 0; font-size: 14px; }}
    pre {{ background: #f4f1ec; border: 1px solid #dfd8cd; border-radius: 8px; padding: 12px; overflow-x: auto; font-size: 12.5px; }}
    @media print {{ body {{ background: #ffffff; padding: 0; }} }}
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>{esc(title)}</h1>
      <p class="muted">Dataset: <strong>{ds_name}</strong> · Generated: {esc(generated_at)}</p>
      {project_line}
    </header>
    {kpi_html}
    {notes_html}
    {charts_html}
    {findings_html}
  </div>
</body>
</html>
"""


def build_pdf_report(
    *,
    title: str,
    generated_at: str,
    dataset: dict[str, Any] | None,
    profile: dict[str, Any] | None,
    analyses: list[dict[str, Any]],
    charts: list[dict[str, Any]],
    notes: str,
    project_name: str | None = None,
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.7 * inch,
        bottomMargin=0.7 * inch,
        title=title,
    )
    styles = getSampleStyleSheet()
    teal = colors.HexColor("#1D5B53")
    muted_col = colors.HexColor("#5C6460")
    border_col = colors.HexColor("#DFD8CD")
    bg_soft = colors.HexColor("#F6F3EE")

    h1 = ParagraphStyle("H1", parent=styles["Heading1"], fontSize=20, textColor=colors.HexColor("#1C221F"), spaceAfter=4)
    h2 = ParagraphStyle("H2", parent=styles["Heading2"], fontSize=13.5, textColor=teal, spaceBefore=14, spaceAfter=6)
    h3 = ParagraphStyle("H3", parent=styles["Heading3"], fontSize=11, textColor=colors.HexColor("#1C221F"), spaceBefore=8, spaceAfter=3)
    meta_st = ParagraphStyle("Meta", parent=styles["Normal"], fontSize=9.5, textColor=muted_col, spaceAfter=6)
    body_st = ParagraphStyle("Body", parent=styles["Normal"], fontSize=10, leading=14, spaceAfter=6)
    code_st = ParagraphStyle("Code", parent=styles["Code"], fontSize=8.5, leading=11, backColor=bg_soft, leftIndent=6, rightIndent=6)

    story: list[Any] = []
    story.append(Paragraph(html.escape(title), h1))
    ds_name = dataset["original_filename"] if dataset else "No dataset attached"
    subtitle = f"Dataset: <b>{html.escape(ds_name)}</b> &nbsp;|&nbsp; Date: {html.escape(generated_at)}"
    if project_name:
        subtitle += f" &nbsp;|&nbsp; Project: <b>{html.escape(project_name)}</b>"
    story.append(Paragraph(subtitle, meta_st))
    story.append(Spacer(1, 6))

    if profile:
        kpi_table = Table(
            [
                ["Rows", "Columns", "Missing cells", "Duplicate rows"],
                [
                    f"{profile['row_count']:,}",
                    str(profile["column_count"]),
                    f"{profile['missing_cell_count']:,}",
                    f"{profile['duplicate_rows']:,}",
                ],
            ],
            colWidths=[1.65 * inch] * 4,
        )
        kpi_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), bg_soft),
                    ("TEXTCOLOR", (0, 0), (-1, 0), muted_col),
                    ("FONTSIZE", (0, 0), (-1, 0), 9),
                    ("FONTSIZE", (0, 1), (-1, 1), 12),
                    ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.6, border_col),
                    ("PADDING", (0, 0), (-1, -1), 7),
                ]
            )
        )
        story.append(kpi_table)
        story.append(Spacer(1, 10))

    if notes.strip():
        story.append(Paragraph("Analyst Notes", h2))
        story.append(Paragraph(html.escape(notes).replace("\n", "<br/>"), body_st))

    if charts:
        story.append(Paragraph("Visual Summary Data", h2))
        for ch in charts[:6]:
            story.append(Paragraph(html.escape(str(ch.get("title", "Chart"))), h3))
            data_items = ch.get("data") or ch.get("points") or []
            if data_items:
                rows = [["Category / Range", "Value"]] + [
                    [str(d.get("label", ""))[:48], str(d.get("value", ""))]
                    for d in data_items[:10]
                ]
                tbl = Table(rows, colWidths=[4.2 * inch, 2.2 * inch])
                tbl.setStyle(
                    TableStyle(
                        [
                            ("BACKGROUND", (0, 0), (-1, 0), bg_soft),
                            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                            ("FONTSIZE", (0, 0), (-1, -1), 9),
                            ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                            ("PADDING", (0, 0), (-1, -1), 5),
                        ]
                    )
                )
                story.append(tbl)
                story.append(Spacer(1, 8))

    if analyses:
        story.append(Paragraph("Selected Findings &amp; Code", h2))
        for a in analyses:
            heading = a.get("title") or a["prompt"]
            story.append(Paragraph(html.escape(heading), h3))
            story.append(
                Paragraph(
                    f"{html.escape(a['kind'].upper())} &nbsp;|&nbsp; {html.escape(a['source'])} &nbsp;|&nbsp; {html.escape(a['created_at'])}",
                    meta_st,
                )
            )
            story.append(Paragraph(html.escape(a["response_text"]).replace("\n", "<br/>"), body_st))
            if a.get("generated_code"):
                story.append(Preformatted(a["generated_code"][:3500], code_st))
                story.append(Spacer(1, 6))

    doc.build(story)
    return buf.getvalue()
