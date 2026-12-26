import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { DataChart } from "../components/DataChart";
import { CodeViewer } from "../components/CodeViewer";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconCode,
  IconLogOut,
  IconMessage,
  IconRefresh,
  IconTable,
  IconTrash,
  IconUpload,
  IconUser,
} from "../components/Icons";
import { apiRequest, formatBytes, formatDateTime } from "../lib/api";

const QUESTION_SUGGESTIONS = [
  "Give me an overview of this dataset",
  "Which columns have missing values?",
  "Are there duplicate rows or unusual gaps?",
  "Which numeric columns are most correlated?",
];

const CODE_SUGGESTIONS = [
  "Clean missing values and summarize key metrics by category",
  "Show top 10 rows and plot the main distribution",
  "Check duplicates, data types, and summary statistics",
];

export function UserWorkspace({
  user,
  theme,
  onToggleTheme,
  onLogout,
  onUserUpdated,
  maxUploadMb,
  notify,
}) {
  const [activeTab, setActiveTab] = useState("data");
  const [datasets, setDatasets] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [datasetToDelete, setDatasetToDelete] = useState(null);
  const fileInputRef = useRef(null);

  // Ollama status
  const [ollama, setOllama] = useState(null);
  const [loadingOllama, setLoadingOllama] = useState(false);
  const [selectedModel, setSelectedModel] = useState("");
  const [includeSample, setIncludeSample] = useState(true);

  // Preview table sorting & filtering
  const [previewSort, setPreviewSort] = useState({ column: null, dir: "asc" });
  const [previewFilter, setPreviewFilter] = useState("");
  const columnProfileRef = useRef(null);
  const previewTableRef = useRef(null);

  // Ask tab
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [latestAnswer, setLatestAnswer] = useState(null);
  const [askError, setAskError] = useState("");

  // Code tab
  const [codeGoal, setCodeGoal] = useState("");
  const [codeLanguage, setCodeLanguage] = useState("python");
  const [generatingCode, setGeneratingCode] = useState(false);
  const [latestCode, setLatestCode] = useState(null);
  const [codeError, setCodeError] = useState("");

  // History tab
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyTab, setHistoryTab] = useState("analysis");
  const [selectedHistoryId, setSelectedHistoryId] = useState(null);

  // Profile tab
  const [profileName, setProfileName] = useState(user.full_name || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileError, setProfileError] = useState("");

  const loadOllamaStatus = useCallback(async () => {
    setLoadingOllama(true);
    try {
      const data = await apiRequest("/api/analysis/ollama/status");
      setOllama(data);
      setSelectedModel((prev) => prev || data.selected_model || "");
    } catch {
      setOllama({
        available: false,
        models: [],
        selected_model: "",
        model_ready: false,
        message: "Could not check Ollama status right now. Local summaries still work.",
        sample_rows_cap: 8,
      });
    } finally {
      setLoadingOllama(false);
    }
  }, []);

  const loadDatasets = useCallback(async () => {
    setLoadingDatasets(true);
    try {
      const data = await apiRequest("/api/datasets");
      setDatasets(data.datasets);
      setSelectedId((prev) => {
        if (prev && data.datasets.some((d) => d.id === prev)) return prev;
        return data.datasets[0]?.id ?? null;
      });
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingDatasets(false);
    }
  }, [notify]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await apiRequest("/api/analysis/history");
      setHistory(data.history);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingHistory(false);
    }
  }, [notify]);

  useEffect(() => {
    loadDatasets();
    loadOllamaStatus();
    loadHistory();
  }, [loadDatasets, loadOllamaStatus, loadHistory]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    apiRequest(`/api/datasets/${selectedId}`)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) notify(err.message, "error");
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, notify]);

  const handleUploadFile = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const data = await apiRequest("/api/datasets/upload", {
        method: "POST",
        body: formData,
        isFormData: true,
      });
      setDatasets((prev) => [data.dataset, ...prev]);
      setSelectedId(data.dataset.id);
      setDetail(data);
      setActiveTab("data");
      notify(`Uploaded ${data.dataset.original_filename}.`, "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleLoadSample = async () => {
    setUploading(true);
    try {
      const data = await apiRequest("/api/datasets/sample", { method: "POST" });
      setDatasets((prev) => [data.dataset, ...prev]);
      setSelectedId(data.dataset.id);
      setDetail(data);
      setActiveTab("data");
      notify("Loaded sample quarterly sales dataset.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setUploading(false);
    }
  };

  const confirmDeleteDataset = async () => {
    if (!datasetToDelete) return;
    const id = datasetToDelete.id;
    setDatasetToDelete(null);
    try {
      await apiRequest(`/api/datasets/${id}`, { method: "DELETE" });
      setDatasets((prev) => {
        const next = prev.filter((d) => d.id !== id);
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
      notify("Dataset removed.", "success");
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleAsk = async (event) => {
    event.preventDefault();
    if (!selectedId || !question.trim()) return;
    setAskError("");
    setAsking(true);
    try {
      const data = await apiRequest("/api/analysis/ask", {
        method: "POST",
        body: {
          dataset_id: selectedId,
          question: question.trim(),
          model: selectedModel || undefined,
          include_sample: includeSample,
        },
      });
      setLatestAnswer(data.analysis);
      setHistory((prev) => [data.analysis, ...prev]);
    } catch (err) {
      setAskError(err.message);
    } finally {
      setAsking(false);
    }
  };

  const handleGenerateCode = async (event) => {
    event.preventDefault();
    if (!selectedId || !codeGoal.trim()) return;
    setCodeError("");
    setGeneratingCode(true);
    try {
      const data = await apiRequest("/api/analysis/generate-code", {
        method: "POST",
        body: {
          dataset_id: selectedId,
          goal: codeGoal.trim(),
          language: codeLanguage,
          model: selectedModel || undefined,
          include_sample: includeSample,
        },
      });
      setLatestCode(data.analysis);
      setHistory((prev) => [data.analysis, ...prev]);
    } catch (err) {
      setCodeError(err.message);
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleDeleteHistoryItem = async (id) => {
    try {
      await apiRequest(`/api/analysis/${id}`, { method: "DELETE" });
      setHistory((prev) => prev.filter((item) => item.id !== id));
      notify("History entry deleted.", "success");
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    setProfileError("");
    setSavingProfile(true);
    try {
      const data = await apiRequest("/api/auth/profile", {
        method: "PATCH",
        body: { full_name: profileName.trim() },
      });
      onUserUpdated(data.user);
      notify("Profile saved.", "success");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setProfileError("");
    setSavingPassword(true);
    try {
      await apiRequest("/api/auth/password", {
        method: "POST",
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      notify("Password updated.", "success");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setSavingPassword(false);
    }
  };

  const activeDataset = detail?.dataset || null;
  const profile = detail?.profile || null;

  const jumpToQuestion = (promptText) => {
    setQuestion(promptText);
    setActiveTab("ask");
  };

  const togglePreviewSort = (colName) => {
    setPreviewSort((prev) => {
      if (prev.column === colName) {
        return { column: colName, dir: prev.dir === "asc" ? "desc" : "asc" };
      }
      return { column: colName, dir: "asc" };
    });
  };

  const displayedPreviewRows = React.useMemo(() => {
    if (!profile?.preview_rows) return [];
    let rows = profile.preview_rows;
    const q = previewFilter.trim().toLowerCase();
    if (q) {
      rows = rows.filter((row) =>
        profile.preview_columns.some((col) =>
          String(row[col] ?? "").toLowerCase().includes(q)
        )
      );
    }
    if (previewSort.column) {
      const col = previewSort.column;
      const mult = previewSort.dir === "asc" ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const va = a[col];
        const vb = b[col];
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        if (typeof va === "number" && typeof vb === "number") {
          return (va - vb) * mult;
        }
        return String(va).localeCompare(String(vb), undefined, { numeric: true }) * mult;
      });
    }
    return rows;
  }, [profile, previewFilter, previewSort]);

  return (
    <div className="app-shell anim-workspace-enter">
      <header className="topbar">
        <div className="topbar-inner">
          <BrandMark subtitle={user.full_name} />
          <div className="topbar-actions">
            {ollama ? (
              <span
                className={`badge ${
                  ollama.available && ollama.model_ready ? "badge--success" : "badge--warning"
                }`}
                title={ollama.message}
              >
                {ollama.available && ollama.model_ready
                  ? `Ollama ready · ${ollama.selected_model}`
                  : "Offline summary mode"}
              </span>
            ) : null}
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
              <IconLogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="workspace-shell">
        <nav className="side-nav" aria-label="Workspace sections">
          <div className="side-nav-label">Workspace</div>
          <button
            type="button"
            className={`nav-tab ${activeTab === "data" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("data")}
          >
            <IconTable size={15} />
            <span>Data & Overview</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "ask" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("ask")}
          >
            <IconMessage size={15} />
            <span>Ask Questions</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "code" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("code")}
          >
            <IconCode size={15} />
            <span>Generate Code</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "history" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            <IconClock size={15} />
            <span>History ({history.length})</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "profile" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("profile")}
          >
            <IconUser size={15} />
            <span>Profile</span>
          </button>
        </nav>

        <main id="main-content" className="workspace-content">

        {activeTab === "profile" ? (
          <div className="two-col anim-panel">
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Your profile</h2>
                  <p className="card-subtitle">Manage your display name and review account details.</p>
                </div>
              </div>
              {profileError ? (
                <div className="banner banner--error" role="alert" style={{ marginBottom: 14 }}>
                  <IconAlert size={16} />
                  <span>{profileError}</span>
                </div>
              ) : null}
              <form className="form-stack" onSubmit={handleSaveProfile}>
                <div className="field">
                  <label htmlFor="profile-name">Full name</label>
                  <input
                    id="profile-name"
                    className="input"
                    required
                    minLength={2}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="profile-email">Email address</label>
                  <input id="profile-email" className="input" value={user.email} disabled />
                </div>
                <div className="field">
                  <span className="muted" style={{ fontSize: 12.5 }}>
                    Account role: <strong>{user.role}</strong> · Joined {formatDateTime(user.created_at)}
                  </span>
                </div>
                <div>
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? "Saving..." : "Save profile"}
                  </button>
                </div>
              </form>
            </section>

            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Change password</h2>
                  <p className="card-subtitle">Use a strong password with letters and numbers or symbols.</p>
                </div>
              </div>
              <form className="form-stack" onSubmit={handleChangePassword}>
                <div className="field">
                  <label htmlFor="current-password">Current password</label>
                  <input
                    id="current-password"
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="new-password">New password</label>
                  <input
                    id="new-password"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div>
                  <button type="submit" className="btn btn-secondary" disabled={savingPassword}>
                    {savingPassword ? "Updating..." : "Update password"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : activeTab === "history" ? (() => {
          const analysisHistory = history.filter((item) => item.kind !== "code");
          const codeHistory = history.filter((item) => item.kind === "code");
          const visibleItems = historyTab === "code" ? codeHistory : analysisHistory;
          const openedItem =
            visibleItems.find((item) => item.id === selectedHistoryId) || null;

          const formatFileLabel = (item) => {
            if (item.kind !== "code") return item.prompt;
            const ext = item.language === "sql" ? "sql" : "py";
            const stem = item.dataset_name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
            return `${stem}_${item.id}.${ext}`;
          };

          return (
            <section className="stack-md anim-panel">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">History</h2>
                    <p className="card-subtitle">
                      Select an entry from the list to open and inspect it.
                    </p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={loadHistory}>
                    <IconRefresh size={14} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div
                  className="auth-tabs"
                  role="tablist"
                  aria-label="History category"
                  style={{ maxWidth: 380, marginTop: 4, marginBottom: 18 }}
                >
                  <button
                    type="button"
                    role="tab"
                    className="auth-tab"
                    aria-selected={historyTab === "analysis"}
                    onClick={() => {
                      setHistoryTab("analysis");
                      setSelectedHistoryId(null);
                    }}
                  >
                    Analysis history ({analysisHistory.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="auth-tab"
                    aria-selected={historyTab === "code"}
                    onClick={() => {
                      setHistoryTab("code");
                      setSelectedHistoryId(null);
                    }}
                  >
                    Code history ({codeHistory.length})
                  </button>
                </div>

                {loadingHistory ? (
                  <p className="muted">Loading history...</p>
                ) : visibleItems.length === 0 ? (
                  <div className="empty-state">
                    <h3>
                      {historyTab === "code"
                        ? "No code files yet"
                        : "No analysis entries yet"}
                    </h3>
                    <p>
                      {historyTab === "code"
                        ? "Generate Python or SQL code for a dataset to see your saved files here."
                        : "Ask a question about a dataset to see your saved answers here."}
                    </p>
                  </div>
                ) : (
                  <div className="history-explorer">
                    <div className="history-file-list" role="listbox" aria-label="Saved items">
                      {visibleItems.map((item) => {
                        const isOpen = openedItem?.id === item.id;
                        return (
                          <div
                            key={item.id}
                            role="option"
                            aria-selected={isOpen}
                            tabIndex={0}
                            className={`history-file-row ${isOpen ? "history-file-row--active" : ""}`}
                            onClick={() => setSelectedHistoryId(isOpen ? null : item.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedHistoryId(isOpen ? null : item.id);
                              }
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                              <span className="history-file-icon" aria-hidden="true">
                                {item.kind === "code" ? <IconCode size={15} /> : <IconMessage size={15} />}
                              </span>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className={`history-file-title ${item.kind === "code" ? "mono" : ""}`}>
                                  {formatFileLabel(item)}
                                </div>
                                <div className="history-file-meta">
                                  {item.kind === "code" ? `${item.prompt} · ` : ""}
                                  {item.dataset_name} · {formatDateTime(item.created_at)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (selectedHistoryId === item.id) setSelectedHistoryId(null);
                                handleDeleteHistoryItem(item.id);
                              }}
                              aria-label={`Delete ${formatFileLabel(item)}`}
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div>
                      {!openedItem ? (
                        <div className="empty-state" style={{ padding: "44px 20px" }}>
                          <h3>
                            {historyTab === "code"
                              ? "Select a code file to open"
                              : "Select an analysis to open"}
                          </h3>
                          <p style={{ marginBottom: 0 }}>
                            Click any item on the left to view its full details
                            {historyTab === "code" ? ", run it in the sandbox, or download it." : "."}
                          </p>
                        </div>
                      ) : (
                        <article
                          key={openedItem.id}
                          className="card anim-panel"
                          style={{ background: "var(--surface-elevated)", padding: 18 }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                              flexWrap: "wrap",
                              marginBottom: 10,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span className="badge badge--accent">
                                {openedItem.kind === "code"
                                  ? `${(openedItem.language || "python").toUpperCase()} code`
                                  : "Question"}
                              </span>
                              <span className="badge">
                                {openedItem.source === "ollama"
                                  ? `Ollama · ${openedItem.model_used}`
                                  : openedItem.source === "template"
                                  ? "Starter template"
                                  : "Local summary"}
                              </span>
                              <span className="muted" style={{ fontSize: 12.5 }}>
                                {openedItem.dataset_name} · {formatDateTime(openedItem.created_at)}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setSelectedHistoryId(null)}
                            >
                              Close
                            </button>
                          </div>
                          <p style={{ fontWeight: 600, marginBottom: 8 }}>{openedItem.prompt}</p>
                          <p
                            className="answer-body secondary"
                            style={{ marginBottom: openedItem.generated_code ? 14 : 0 }}
                          >
                            {openedItem.response_text}
                          </p>
                          {openedItem.generated_code ? (
                            <CodeViewer
                              code={openedItem.generated_code}
                              language={openedItem.language || "python"}
                              analysisId={openedItem.id}
                              datasetId={openedItem.dataset_id}
                            />
                          ) : null}
                        </article>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })() : (
          <div className="workspace-grid anim-panel">
            {/* Sidebar: Upload + dataset list */}
            <aside className="stack-md">
              <section className="card" style={{ padding: 16 }}>
                <h2 className="card-title" style={{ fontSize: 15, marginBottom: 10 }}>
                  Upload dataset
                </h2>
                <div
                  className={`dropzone ${dragOver ? "dropzone--drag" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-label="Upload a CSV, TSV, JSON, or Excel dataset"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    handleUploadFile(file);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.json,.xlsx"
                    onChange={(e) => handleUploadFile(e.target.files?.[0])}
                  />
                  <div style={{ display: "grid", justifyItems: "center", gap: 6 }}>
                    <IconUpload size={20} />
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {uploading ? "Processing file..." : "Choose or drop a file"}
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      CSV, TSV, JSON, or XLSX · Max {maxUploadMb} MB
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-block"
                  style={{ marginTop: 10 }}
                  onClick={handleLoadSample}
                  disabled={uploading}
                >
                  Try sample sales dataset
                </button>
              </section>

              <section className="card" style={{ padding: 16 }}>
                <div className="card-header" style={{ marginBottom: 10 }}>
                  <h2 className="card-title" style={{ fontSize: 15 }}>
                    Your datasets ({datasets.length})
                  </h2>
                </div>
                {loadingDatasets ? (
                  <p className="muted" style={{ fontSize: 13 }}>Loading datasets...</p>
                ) : datasets.length === 0 ? (
                  <p className="muted" style={{ fontSize: 13 }}>
                    No datasets uploaded yet. Upload a file or load the sample to begin.
                  </p>
                ) : (
                  <div className="dataset-list">
                    {datasets.map((ds) => {
                      const active = ds.id === selectedId;
                      return (
                        <div
                          key={ds.id}
                          className={`dataset-item ${active ? "dataset-item--active" : ""}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedId(ds.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedId(ds.id);
                            }
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className="dataset-item-name">{ds.original_filename}</div>
                            <div className="dataset-item-meta">
                              {ds.row_count.toLocaleString()} rows · {ds.column_count} cols ·{" "}
                              {formatBytes(ds.file_size_bytes)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Remove ${ds.original_filename}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDatasetToDelete(ds);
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
            </aside>

            {/* Main content area */}
            <div className="stack-lg">
              {!selectedId || (!loadingDetail && !activeDataset) ? (
                <section className="empty-state">
                  <h3>Select or upload a dataset</h3>
                  <p>
                    Your files stay on this machine. Upload a CSV, TSV, JSON, or Excel workbook to
                    inspect columns, view summary charts, ask questions, and generate analysis code.
                  </p>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <IconUpload size={15} />
                      <span>Upload dataset</span>
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={handleLoadSample}>
                      Try sample sales data
                    </button>
                  </div>
                </section>
              ) : loadingDetail ? (
                <section className="card" style={{ padding: 36, textAlign: "center" }}>
                  <span className="spinner" aria-hidden="true" />
                  <p className="muted" style={{ marginTop: 10 }}>
                    Reading and profiling dataset...
                  </p>
                </section>
              ) : activeTab === "data" ? (
                <>
                  <section className="kpi-grid">
                    <button
                      type="button"
                      className="kpi-card kpi-card--interactive"
                      onClick={() => previewTableRef.current?.scrollIntoView({ behavior: "smooth" })}
                      title="Jump to data preview table"
                    >
                      <div className="kpi-label">Rows</div>
                      <div className="kpi-value">{profile.row_count.toLocaleString()}</div>
                      <div className="kpi-note">{activeDataset.file_format.toUpperCase()} · Click to preview</div>
                    </button>
                    <button
                      type="button"
                      className="kpi-card kpi-card--interactive"
                      onClick={() => columnProfileRef.current?.scrollIntoView({ behavior: "smooth" })}
                      title="Jump to column profile"
                    >
                      <div className="kpi-label">Columns</div>
                      <div className="kpi-value">{profile.column_count}</div>
                      <div className="kpi-note">
                        {profile.columns.filter((c) => c.kind === "numeric").length} numeric · Click to inspect
                      </div>
                    </button>
                    <button
                      type="button"
                      className="kpi-card kpi-card--interactive"
                      onClick={() => jumpToQuestion("Which columns have missing values?")}
                      title="Ask about missing values"
                    >
                      <div className="kpi-label">Missing cells</div>
                      <div className="kpi-value">{profile.missing_cell_count.toLocaleString()}</div>
                      <div className="kpi-note">
                        {profile.missing_cell_count === 0 ? "Complete table · Click to check" : "Click to inspect"}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="kpi-card kpi-card--interactive"
                      onClick={() => jumpToQuestion("Are there duplicate rows or unusual gaps?")}
                      title="Ask about duplicate rows"
                    >
                      <div className="kpi-label">Duplicate rows</div>
                      <div className="kpi-value">{profile.duplicate_rows.toLocaleString()}</div>
                      <div className="kpi-note">{formatBytes(activeDataset.file_size_bytes)} · Click to check</div>
                    </button>
                  </section>

                  {profile.charts.length > 0 ? (
                    <section className="stack-md">
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                        <h2 style={{ fontSize: 17 }}>Quick visual summary</h2>
                        <span className="muted" style={{ fontSize: 12.5 }}>
                          Hover bars for exact percentages · Click any bar to ask about it
                        </span>
                      </div>
                      <div className="chart-grid">
                        {profile.charts.map((chart) => (
                          <DataChart
                            key={chart.id}
                            chart={chart}
                            onSelectBar={(colName, item) =>
                              jumpToQuestion(
                                `Explain what "${item.label}" (${item.value} rows) means in the ${colName} column.`
                              )
                            }
                          />
                        ))}
                      </div>
                    </section>
                  ) : null}

                  <section className="card" ref={columnProfileRef}>
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">Column profile</h2>
                        <p className="card-subtitle">
                          Detected types, missing counts, and unique values. Click any column row to ask about it.
                        </p>
                      </div>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Column</th>
                            <th>Type</th>
                            <th>Missing</th>
                            <th>Unique</th>
                            <th>Sample values</th>
                          </tr>
                        </thead>
                        <tbody>
                          {profile.columns.map((col) => (
                            <tr
                              key={col.name}
                              className="interactive-tr"
                              onClick={() =>
                                jumpToQuestion(`Summarize the "${col.name}" column and any notable patterns.`)
                              }
                              title={`Click to ask about ${col.name}`}
                            >
                              <td className="mono" style={{ fontWeight: 600 }}>
                                {col.name}
                              </td>
                              <td>
                                <span className="badge">{col.kind}</span>
                              </td>
                              <td>
                                {col.missing_count > 0 ? (
                                  <span style={{ color: "var(--warning)" }}>
                                    {col.missing_count.toLocaleString()} ({col.missing_pct}%)
                                  </span>
                                ) : (
                                  <span className="muted">0</span>
                                )}
                              </td>
                              <td>{col.unique_count.toLocaleString()}</td>
                              <td className="muted mono" style={{ fontSize: 12.5 }}>
                                {col.sample_values.filter((v) => v !== null).join(", ") || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {profile.numeric_summary.length > 0 ? (
                    <section className="card">
                      <div className="card-header">
                        <div>
                          <h2 className="card-title">Numeric summary statistics</h2>
                          <p className="card-subtitle">Computed locally with pandas and NumPy. Click a row to ask about it.</p>
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Column</th>
                              <th>Min</th>
                              <th>Median</th>
                              <th>Mean</th>
                              <th>Max</th>
                              <th>Std dev</th>
                            </tr>
                          </thead>
                          <tbody>
                            {profile.numeric_summary.map((s) => (
                              <tr
                                key={s.column}
                                className="interactive-tr"
                                onClick={() =>
                                  jumpToQuestion(`Analyze the distribution and outliers of "${s.column}".`)
                                }
                                title={`Click to ask about ${s.column}`}
                              >
                                <td className="mono" style={{ fontWeight: 600 }}>
                                  {s.column}
                                </td>
                                <td>{s.min ?? "—"}</td>
                                <td>{s.median ?? "—"}</td>
                                <td>{s.mean ?? "—"}</td>
                                <td>{s.max ?? "—"}</td>
                                <td>{s.std ?? "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ) : null}

                  <section className="card" ref={previewTableRef}>
                    <div className="card-header" style={{ flexWrap: "wrap" }}>
                      <div>
                        <h2 className="card-title">Data preview</h2>
                        <p className="card-subtitle">
                          {profile.preview_truncated
                            ? `Showing ${displayedPreviewRows.length} of the first ${profile.preview_rows.length} rows (${profile.row_count.toLocaleString()} total). Click any header to sort.`
                            : `Showing ${displayedPreviewRows.length} of ${profile.preview_rows.length} rows. Click any header to sort.`}
                        </p>
                      </div>
                      <input
                        type="search"
                        className="input"
                        style={{ maxWidth: 240, padding: "7px 10px", fontSize: 13 }}
                        placeholder="Filter preview rows..."
                        aria-label="Filter preview rows"
                        value={previewFilter}
                        onChange={(e) => setPreviewFilter(e.target.value)}
                      />
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            {profile.preview_columns.map((col) => {
                              const sorted = previewSort.column === col;
                              return (
                                <th
                                  key={col}
                                  className="sortable-th"
                                  onClick={() => togglePreviewSort(col)}
                                  title={`Sort by ${col}`}
                                >
                                  {col}{" "}
                                  {sorted ? (previewSort.dir === "asc" ? "↑" : "↓") : ""}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {displayedPreviewRows.map((row, idx) => (
                            <tr key={idx}>
                              {profile.preview_columns.map((col) => (
                                <td key={col} className="mono" style={{ fontSize: 12.5 }}>
                                  {row[col] === null || row[col] === undefined ? (
                                    <span className="muted">null</span>
                                  ) : (
                                    String(row[col])
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              ) : (
                /* Ask or Generate Code view */
                <>
                  {/* Ollama status + privacy notice */}
                  <section
                    className={`banner ${
                      ollama?.available && ollama?.model_ready
                        ? "banner--success"
                        : "banner--warning"
                    }`}
                    role="status"
                  >
                    {ollama?.available && ollama?.model_ready ? (
                      <IconCheck size={16} />
                    ) : (
                      <IconAlert size={16} />
                    )}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>
                        {ollama?.available && ollama?.model_ready
                          ? `Connected to local Ollama (${ollama.selected_model})`
                          : "Local Ollama model unavailable — using built-in offline fallbacks"}
                      </div>
                      <div style={{ marginTop: 2, fontSize: 13 }}>
                        {ollama?.message}
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12.5, opacity: 0.9 }}>
                        Privacy note: When Ollama is connected, your prompt, column schema, summary
                        statistics{includeSample ? `, and up to ${ollama?.sample_rows_cap ?? 8} sample rows` : ""} are sent only to your local Ollama service. No external cloud requests are made.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={loadOllamaStatus}
                      disabled={loadingOllama}
                    >
                      <IconRefresh size={14} />
                      <span>Check</span>
                    </button>
                  </section>

                  <section className="card">
                    <div className="card-header">
                      <div>
                        <h2 className="card-title">
                          {activeTab === "ask"
                            ? `Ask about ${activeDataset.original_filename}`
                            : `Generate analysis code for ${activeDataset.original_filename}`}
                        </h2>
                        <p className="card-subtitle">
                          {activeTab === "ask"
                            ? "Get plain-language insights grounded in your dataset's columns and statistics."
                            : "Review and download Python or SQL snippets. Generated code is never executed automatically."}
                        </p>
                      </div>
                    </div>

                    <form
                      className="form-stack"
                      onSubmit={activeTab === "ask" ? handleAsk : handleGenerateCode}
                    >
                      <div className="two-col">
                        {ollama?.models?.length > 0 ? (
                          <div className="field">
                            <label htmlFor="model-select">Local Ollama model</label>
                            <select
                              id="model-select"
                              className="select"
                              value={selectedModel}
                              onChange={(e) => setSelectedModel(e.target.value)}
                            >
                              {ollama.models.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="field">
                            <label htmlFor="model-input">Model name (when Ollama is running)</label>
                            <input
                              id="model-input"
                              className="input"
                              value={selectedModel}
                              onChange={(e) => setSelectedModel(e.target.value)}
                              placeholder="llama3.2"
                            />
                          </div>
                        )}

                        {activeTab === "code" ? (
                          <div className="field">
                            <label htmlFor="code-language">Language</label>
                            <select
                              id="code-language"
                              className="select"
                              value={codeLanguage}
                              onChange={(e) => setCodeLanguage(e.target.value)}
                            >
                              <option value="python">Python (pandas & matplotlib)</option>
                              <option value="sql">SQL</option>
                            </select>
                          </div>
                        ) : null}
                      </div>

                      <div className="field">
                        <label htmlFor="prompt-box">
                          {activeTab === "ask" ? "Your question" : "What should the code do?"}
                        </label>
                        <textarea
                          id="prompt-box"
                          className="textarea"
                          required
                          value={activeTab === "ask" ? question : codeGoal}
                          onChange={(e) =>
                            activeTab === "ask"
                              ? setQuestion(e.target.value)
                              : setCodeGoal(e.target.value)
                          }
                          placeholder={
                            activeTab === "ask"
                              ? "For example: Which columns have missing values and what should I inspect first?"
                              : "For example: Summarize revenue by region and plot a bar chart of the results."
                          }
                        />
                        <div className="chip-row" style={{ marginTop: 4 }}>
                          {(activeTab === "ask" ? QUESTION_SUGGESTIONS : CODE_SUGGESTIONS).map(
                            (suggestion) => (
                              <button
                                key={suggestion}
                                type="button"
                                className="chip"
                                onClick={() =>
                                  activeTab === "ask"
                                    ? setQuestion(suggestion)
                                    : setCodeGoal(suggestion)
                                }
                              >
                                {suggestion}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={includeSample}
                          onChange={(e) => setIncludeSample(e.target.checked)}
                        />
                        <span>
                          Include up to {ollama?.sample_rows_cap ?? 8} sample rows when sending to
                          local Ollama (uncheck to send schema and summary statistics only).
                        </span>
                      </label>

                      {(activeTab === "ask" ? askError : codeError) ? (
                        <div className="banner banner--error" role="alert">
                          <IconAlert size={16} />
                          <span>{activeTab === "ask" ? askError : codeError}</span>
                        </div>
                      ) : null}

                      <div>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={activeTab === "ask" ? asking : generatingCode}
                        >
                          {(activeTab === "ask" ? asking : generatingCode) ? (
                            <span className="spinner" aria-hidden="true" />
                          ) : null}
                          <span>
                            {activeTab === "ask"
                              ? asking
                                ? "Analyzing..."
                                : "Answer question"
                              : generatingCode
                              ? "Generating code..."
                              : "Generate code"}
                          </span>
                        </button>
                      </div>
                    </form>
                  </section>

                  {activeTab === "ask" && latestAnswer ? (
                    <section className="card anim-panel">
                      <div className="card-header">
                        <div>
                          <h3 className="card-title">Answer</h3>
                          <p className="card-subtitle">{latestAnswer.prompt}</p>
                        </div>
                        <span className="badge badge--accent">
                          {latestAnswer.source === "ollama"
                            ? `Ollama · ${latestAnswer.model_used}`
                            : "Local summary"}
                        </span>
                      </div>
                      {latestAnswer.ollama_notice ? (
                        <div className="banner banner--info" style={{ marginBottom: 14 }}>
                          <IconAlert size={15} />
                          <span>{latestAnswer.ollama_notice}</span>
                        </div>
                      ) : null}
                      <div className="answer-body">{latestAnswer.response_text}</div>
                    </section>
                  ) : null}

                  {activeTab === "code" && latestCode ? (
                    <section className="card anim-panel">
                      <div className="card-header">
                        <div>
                          <h3 className="card-title">Generated code</h3>
                          <p className="card-subtitle">{latestCode.prompt}</p>
                        </div>
                        <span className="badge badge--accent">
                          {latestCode.source === "ollama"
                            ? `Ollama · ${latestCode.model_used}`
                            : "Starter template"}
                        </span>
                      </div>
                      {latestCode.ollama_notice ? (
                        <div className="banner banner--info" style={{ marginBottom: 14 }}>
                          <IconAlert size={15} />
                          <span>{latestCode.ollama_notice}</span>
                        </div>
                      ) : null}
                      <p className="secondary" style={{ fontSize: 14, marginBottom: 12 }}>
                        {latestCode.response_text}
                      </p>
                      <CodeViewer
                        code={latestCode.generated_code}
                        language={latestCode.language || "python"}
                        analysisId={latestCode.id}
                        datasetId={latestCode.dataset_id}
                      />
                    </section>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(datasetToDelete)}
        title="Remove dataset?"
        description={
          datasetToDelete
            ? `This permanently deletes "${datasetToDelete.original_filename}" from your local storage. Your past text history entries will remain.`
            : ""
        }
        confirmLabel="Remove dataset"
        destructive
        onConfirm={confirmDeleteDataset}
        onCancel={() => setDatasetToDelete(null)}
      />
    </div>
  );
}
