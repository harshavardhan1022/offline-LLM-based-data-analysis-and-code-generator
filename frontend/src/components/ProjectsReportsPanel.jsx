import React, { useState } from "react";
import { IconAlert, IconDownload, IconFolder, IconTrash } from "./Icons";
import { apiRequest, formatDateTime } from "../lib/api";

export function ProjectsReportsPanel({
  projects,
  datasets,
  history,
  activeDatasetId,
  onProjectsChanged,
  onOpenDataset,
  notify,
}) {
  const [selectedProjectId, setSelectedProjectId] = useState(projects[0]?.id || null);
  const [projectDetail, setProjectDetail] = useState(null);
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjDsId, setNewProjDsId] = useState(activeDatasetId || "");
  const [creating, setCreating] = useState(false);

  // Notes editing
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  // Report export state
  const [reportTitle, setReportTitle] = useState("Dataset Analysis Report");
  const [reportFormat, setReportFormat] = useState("html");
  const [reportNotes, setReportNotes] = useState("");
  const [selectedFindingIds, setSelectedFindingIds] = useState(new Set());
  const [includeCharts, setIncludeCharts] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const openProject = async (projId) => {
    setSelectedProjectId(projId);
    setError("");
    try {
      const data = await apiRequest(`/api/projects/${projId}`);
      setProjectDetail(data);
      setNotesDraft(data.project.notes || "");
      setReportTitle(`${data.project.name} — Report`);
      setReportNotes(data.project.notes || "");
      setSelectedFindingIds(new Set(data.analyses.map((a) => a.id)));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateProject = async (event) => {
    event.preventDefault();
    if (!newProjName.trim()) return;
    setError("");
    setCreating(true);
    try {
      const data = await apiRequest("/api/projects", {
        method: "POST",
        body: {
          name: newProjName.trim(),
          description: newProjDesc.trim(),
          dataset_id: newProjDsId ? Number(newProjDsId) : null,
        },
      });
      setNewProjName("");
      setNewProjDesc("");
      notify(`Created project "${data.project.name}".`, "success");
      await onProjectsChanged();
      await openProject(data.project.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!projectDetail) return;
    setSavingNotes(true);
    try {
      const data = await apiRequest(`/api/projects/${projectDetail.project.id}`, {
        method: "PATCH",
        body: { notes: notesDraft },
      });
      setProjectDetail((prev) => ({ ...prev, project: data.project }));
      setReportNotes(notesDraft);
      notify("Project notes saved.", "success");
      onProjectsChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDeleteProject = async (projId) => {
    try {
      await apiRequest(`/api/projects/${projId}`, { method: "DELETE" });
      if (selectedProjectId === projId) {
        setSelectedProjectId(null);
        setProjectDetail(null);
      }
      notify("Project deleted.", "success");
      onProjectsChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportReport = async (event) => {
    event.preventDefault();
    setError("");
    setExporting(true);
    try {
      const response = await fetch("/api/reports/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "LocalDataAnalyst",
        },
        credentials: "same-origin",
        body: JSON.stringify({
          title: reportTitle.trim() || "Dataset Analysis Report",
          format: reportFormat,
          dataset_id: projectDetail?.project?.dataset_id || activeDatasetId || null,
          project_id: projectDetail?.project?.id || null,
          analysis_ids: Array.from(selectedFindingIds),
          include_charts: includeCharts,
          notes: reportNotes,
        }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.detail || "Could not export report.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(reportTitle || "report").replace(/[^a-zA-Z0-9_-]/g, "_")}.${reportFormat}`;
      link.click();
      URL.revokeObjectURL(url);
      notify(`Exported ${reportFormat.toUpperCase()} report.`, "success");
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const availableFindings = projectDetail?.analyses?.length ? projectDetail.analyses : history;

  return (
    <div className="stack-lg anim-panel">
      {error ? (
        <div className="banner banner--error" role="alert">
          <IconAlert size={16} />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="two-col">
        {/* Left: Create & list projects */}
        <div className="stack-md">
          <section className="card">
            <h2 className="card-title" style={{ marginBottom: 10 }}>New analysis project</h2>
            <form className="form-stack" onSubmit={handleCreateProject}>
              <div className="field">
                <label htmlFor="proj-name">Project name</label>
                <input
                  id="proj-name"
                  className="input"
                  required
                  minLength={2}
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Q2 Revenue Review"
                />
              </div>
              <div className="field">
                <label htmlFor="proj-ds">Dataset (optional)</label>
                <select
                  id="proj-ds"
                  className="select"
                  value={newProjDsId}
                  onChange={(e) => setNewProjDsId(e.target.value)}
                >
                  <option value="">None linked yet</option>
                  {datasets.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.original_filename}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="proj-desc">Description (optional)</label>
                <input
                  id="proj-desc"
                  className="input"
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Key questions, scripts, and charts"
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={creating}>
                <IconFolder size={15} />
                <span>{creating ? "Creating..." : "Create project"}</span>
              </button>
            </form>
          </section>

          <section className="card">
            <h3 className="card-title" style={{ marginBottom: 10 }}>
              Your projects ({projects.length})
            </h3>
            {projects.length === 0 ? (
              <p className="muted" style={{ fontSize: 13.5 }}>
                No projects yet. Create one to group a dataset, notes, charts, and findings together.
              </p>
            ) : (
              <div className="history-file-list">
                {projects.map((p) => {
                  const isOpen = projectDetail?.project?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      className={`history-file-row ${isOpen ? "history-file-row--active" : ""}`}
                      onClick={() => openProject(p.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openProject(p.id);
                        }
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                        <span className="history-file-icon">
                          <IconFolder size={15} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="history-file-title">{p.name}</div>
                          <div className="history-file-meta">
                            {p.dataset_name || "No dataset"} · {p.analysis_count} item(s)
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Delete ${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteProject(p.id);
                        }}
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Open project detail & Report export */}
        <div className="stack-md">
          {projectDetail ? (
            <section className="card anim-panel">
              <div className="card-header">
                <div>
                  <h2 className="card-title">{projectDetail.project.name}</h2>
                  <p className="card-subtitle">
                    {projectDetail.project.description || "Private analysis project"} · Updated{" "}
                    {formatDateTime(projectDetail.project.updated_at)}
                  </p>
                </div>
                {projectDetail.project.dataset_id && onOpenDataset ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenDataset(projectDetail.project.dataset_id)}
                  >
                    Open dataset
                  </button>
                ) : null}
              </div>

              <div className="field" style={{ marginBottom: 12 }}>
                <label htmlFor="proj-notes">Project notes</label>
                <textarea
                  id="proj-notes"
                  className="textarea"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Write findings, decisions, or reminders..."
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSaveNotes}
                disabled={savingNotes}
              >
                {savingNotes ? "Saving..." : "Save notes"}
              </button>

              {projectDetail.project.charts?.length > 0 ? (
                <div style={{ marginTop: 16 }}>
                  <div className="muted" style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                    Saved charts ({projectDetail.project.charts.length})
                  </div>
                  <div className="chip-row">
                    {projectDetail.project.charts.map((c, idx) => (
                      <span key={idx} className="badge badge--accent">
                        {c.title}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Export report</h2>
                <p className="card-subtitle">
                  Download a self-contained HTML or PDF report with dataset summary, charts, selected findings, and notes.
                </p>
              </div>
            </div>

            <form className="form-stack" onSubmit={handleExportReport}>
              <div className="two-col">
                <div className="field">
                  <label htmlFor="rep-title">Report title</label>
                  <input
                    id="rep-title"
                    className="input"
                    required
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="rep-format">Format</label>
                  <select
                    id="rep-format"
                    className="select"
                    value={reportFormat}
                    onChange={(e) => setReportFormat(e.target.value)}
                  >
                    <option value="html">HTML (printable web report)</option>
                    <option value="pdf">PDF document</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="rep-notes">Report notes (optional)</label>
                <textarea
                  id="rep-notes"
                  className="textarea"
                  style={{ minHeight: 70 }}
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Summary notes to include at the top of the report..."
                />
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeCharts}
                  onChange={(e) => setIncludeCharts(e.target.checked)}
                />
                <span>Include visual summary charts</span>
              </label>

              {availableFindings.length > 0 ? (
                <div className="field">
                  <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
                    Select findings to include ({selectedFindingIds.size} selected)
                  </span>
                  <div style={{ maxHeight: 160, overflowY: "auto", display: "grid", gap: 6, marginTop: 4 }}>
                    {availableFindings.slice(0, 20).map((item) => (
                      <label key={item.id} className="checkbox-row" style={{ fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={selectedFindingIds.has(item.id)}
                          onChange={(e) => {
                            const next = new Set(selectedFindingIds);
                            if (e.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            setSelectedFindingIds(next);
                          }}
                        />
                        <span>
                          <strong>{item.title || item.prompt}</strong>{" "}
                          <span className="muted">({item.dataset_name})</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              <div>
                <button type="submit" className="btn btn-primary" disabled={exporting}>
                  <IconDownload size={15} />
                  <span>{exporting ? "Generating report..." : `Export ${reportFormat.toUpperCase()} report`}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
