import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { DataChart } from "../components/DataChart";
import { CodeViewer } from "../components/CodeViewer";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CleaningPanel } from "../components/CleaningPanel";
import { ExplorePanel } from "../components/ExplorePanel";
import { ComparePanel } from "../components/ComparePanel";
import { ProjectsReportsPanel } from "../components/ProjectsReportsPanel";
import {
  IconAlert,
  IconCheck,
  IconClean,
  IconClock,
  IconCode,
  IconCompare,
  IconFolder,
  IconLogOut,
  IconMessage,
  IconRefresh,
  IconSliders,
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

  // Ollama & privacy controls
  const [ollama, setOllama] = useState(null);
  const [loadingOllama, setLoadingOllama] = useState(false);
  const [selectedModel, setSelectedModel] = useState("");
  const [includeSample, setIncludeSample] = useState(true);
  const [sampleRows, setSampleRows] = useState(8);
  const [localOnly, setLocalOnly] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState("");

  // Projects state
  const [projects, setProjects] = useState([]);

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
  const [codeLanguage, setCodeLanguage] = useState(
    user.profile_data?.preferred_language === "sql" ? "sql" : "python"
  );
  const [generatingCode, setGeneratingCode] = useState(false);
  const [latestCode, setLatestCode] = useState(null);
  const [codeError, setCodeError] = useState("");

  // History tab
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyTab, setHistoryTab] = useState("analysis");
  const [selectedHistoryId, setSelectedHistoryId] = useState(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyTagFilter, setHistoryTagFilter] = useState("");
  const [historyProjectFilter, setHistoryProjectFilter] = useState("");
  const [editingTitle, setEditingTitle] = useState("");
  const [editingTags, setEditingTags] = useState("");
  const [editingProjectId, setEditingProjectId] = useState("");
  const [savingHistoryMeta, setSavingHistoryMeta] = useState(false);

  // Profile tab
  const savedProfile = user.profile_data || {};
  const [profileName, setProfileName] = useState(user.full_name || "");
  const [profileData, setProfileData] = useState({
    headline: savedProfile.headline || "",
    bio: savedProfile.bio || "",
    analyst_track: savedProfile.analyst_track || "Data Analyst",
    experience_level: savedProfile.experience_level || "Intermediate",
    primary_goal: savedProfile.primary_goal || "Explore & clean data",
    work_style: savedProfile.work_style || "Detail-oriented",
    preferred_language: savedProfile.preferred_language || "python",
    explanation_style: savedProfile.explanation_style || "Concise",
  });
  const [openProfileSections, setOpenProfileSections] = useState({
    personal: true,
    candidate: true,
    preferences: false,
    security: false,
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [photoLightboxOpen, setPhotoLightboxOpen] = useState(false);
  const avatarInputRef = useRef(null);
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
    if (!photoLightboxOpen) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setPhotoLightboxOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [photoLightboxOpen]);

  const loadProjects = useCallback(async () => {
    try {
      const data = await apiRequest("/api/projects");
      setProjects(data.projects || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadDatasets();
    loadOllamaStatus();
    loadHistory();
    loadProjects();
  }, [loadDatasets, loadOllamaStatus, loadHistory, loadProjects]);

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
          include_sample: !localOnly && includeSample && sampleRows > 0,
          sample_rows: localOnly || !includeSample ? 0 : Number(sampleRows),
          local_only: localOnly,
          project_id: targetProjectId ? Number(targetProjectId) : undefined,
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
          include_sample: !localOnly && includeSample && sampleRows > 0,
          sample_rows: localOnly || !includeSample ? 0 : Number(sampleRows),
          local_only: localOnly,
          project_id: targetProjectId ? Number(targetProjectId) : undefined,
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

  const handleSaveHistoryMeta = async (itemId) => {
    setSavingHistoryMeta(true);
    try {
      const tagsList = editingTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const data = await apiRequest(`/api/analysis/${itemId}`, {
        method: "PATCH",
        body: {
          title: editingTitle.trim(),
          tags: tagsList,
          project_id: editingProjectId ? Number(editingProjectId) : 0,
        },
      });
      setHistory((prev) => prev.map((it) => (it.id === itemId ? data.analysis : it)));
      loadProjects();
      notify("Saved analysis details.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSavingHistoryMeta(false);
    }
  };

  const handleSaveChartToProject = async (projectId, chartObj) => {
    try {
      const detailData = await apiRequest(`/api/projects/${projectId}`);
      const existingCharts = detailData.project.charts || [];
      await apiRequest(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: { charts: [...existingCharts, chartObj] },
      });
      loadProjects();
      notify(`Saved chart to "${detailData.project.name}".`, "success");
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
        body: { full_name: profileName.trim(), profile_data: profileData },
      });
      onUserUpdated(data.user);
      setCodeLanguage(profileData.preferred_language === "sql" ? "sql" : "python");
      notify("Profile saved.", "success");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadAvatar = async (file) => {
    if (!file) return;
    setProfileError("");
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const data = await apiRequest("/api/auth/avatar", {
        method: "POST",
        body: formData,
        isFormData: true,
      });
      onUserUpdated(data.user);
      notify("Profile photo updated.", "success");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    setProfileError("");
    setUploadingAvatar(true);
    try {
      const data = await apiRequest("/api/auth/avatar", { method: "DELETE" });
      onUserUpdated(data.user);
      notify("Profile photo removed.", "success");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const toggleProfileSection = (key) => {
    setOpenProfileSections((prev) => ({ ...prev, [key]: !prev[key] }));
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
            className={`nav-tab ${activeTab === "clean" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("clean")}
          >
            <IconClean size={15} />
            <span>Clean Data</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "explore" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("explore")}
          >
            <IconSliders size={15} />
            <span>Visual Explorer</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "compare" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("compare")}
          >
            <IconCompare size={15} />
            <span>Compare</span>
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
            className={`nav-tab ${activeTab === "projects" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("projects")}
          >
            <IconFolder size={15} />
            <span>Projects & Reports</span>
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
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={`${user.full_name}'s profile`}
                className="nav-avatar-thumb"
                title="Click to view larger photo"
                onClick={(e) => {
                  e.stopPropagation();
                  setPhotoLightboxOpen(true);
                }}
              />
            ) : null}
            <span>Profile</span>
          </button>
        </nav>

        <main id="main-content" className="workspace-content">

        {activeTab === "profile" ? (() => {
          const initials = (user.full_name || user.email || "U")
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() || "")
            .join("");

          return (
            <div className="profile-layout anim-panel">
              {/* Centered Profile Photo Hero */}
              <section className="profile-hero">
                {user.avatar_url ? (
                  <button
                    type="button"
                    className="avatar-circle avatar-circle--clickable"
                    aria-label="Open larger profile photo"
                    title="Click to view larger photo"
                    onClick={() => setPhotoLightboxOpen(true)}
                  >
                    <img src={user.avatar_url} alt={`${user.full_name}'s profile`} />
                  </button>
                ) : (
                  <div className="avatar-circle" aria-label="Profile initials">
                    <span>{initials}</span>
                  </div>
                )}

                <div>
                  <h2 style={{ fontSize: 20, fontWeight: 700 }}>{user.full_name}</h2>
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>
                    {profileData.headline || profileData.analyst_track} · {profileData.experience_level}
                  </p>
                </div>

                <div className="chip-row" style={{ justifyContent: "center" }}>
                  <span className="badge badge--accent">{profileData.analyst_track}</span>
                  <span className="badge">{profileData.work_style}</span>
                  <span className="badge">{profileData.primary_goal}</span>
                </div>

                <input
                  ref={avatarInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  style={{ display: "none" }}
                  onChange={(e) => handleUploadAvatar(e.target.files?.[0])}
                />
                <div className="profile-photo-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={uploadingAvatar}
                  >
                    {uploadingAvatar ? "Uploading..." : user.avatar_url ? "Change photo" : "Upload photo"}
                  </button>
                  {user.avatar_url ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleRemoveAvatar}
                      disabled={uploadingAvatar}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                <span className="field-hint">PNG, JPG, or WEBP up to 2 MB (stored locally).</span>
              </section>

              {profileError ? (
                <div className="banner banner--error" role="alert">
                  <IconAlert size={16} />
                  <span>{profileError}</span>
                </div>
              ) : null}

              <form className="stack-md" onSubmit={handleSaveProfile}>
                {/* 1. Personal info dropdown */}
                <section className="accordion-card">
                  <button
                    type="button"
                    className="accordion-trigger"
                    aria-expanded={openProfileSections.personal}
                    onClick={() => toggleProfileSection("personal")}
                  >
                    <div>
                      <div className="card-title">Personal info</div>
                      <div className="card-subtitle">Name, email, headline, and short bio</div>
                    </div>
                    <span
                      className={`accordion-chevron ${
                        openProfileSections.personal ? "accordion-chevron--open" : ""
                      }`}
                      aria-hidden="true"
                    >
                      ▾
                    </span>
                  </button>
                  {openProfileSections.personal ? (
                    <div className="accordion-body form-stack anim-panel" style={{ paddingTop: 14 }}>
                      <div className="two-col">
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
                      </div>
                      <div className="field">
                        <label htmlFor="profile-headline">Headline / Role title</label>
                        <input
                          id="profile-headline"
                          className="input"
                          maxLength={120}
                          value={profileData.headline}
                          onChange={(e) =>
                            setProfileData({ ...profileData, headline: e.target.value })
                          }
                          placeholder="e.g., Retail Operations Analyst"
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="profile-bio">Short bio</label>
                        <textarea
                          id="profile-bio"
                          className="textarea"
                          style={{ minHeight: 72 }}
                          maxLength={400}
                          value={profileData.bio}
                          onChange={(e) =>
                            setProfileData({ ...profileData, bio: e.target.value })
                          }
                          placeholder="A brief note about the datasets or problems you work on..."
                        />
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* 2. Candidate & Analyst personality dropdown */}
                <section className="accordion-card">
                  <button
                    type="button"
                    className="accordion-trigger"
                    aria-expanded={openProfileSections.candidate}
                    onClick={() => toggleProfileSection("candidate")}
                  >
                    <div>
                      <div className="card-title">Candidate & Analyst profile</div>
                      <div className="card-subtitle">
                        Role track, experience level, primary goal, and work style
                      </div>
                    </div>
                    <span
                      className={`accordion-chevron ${
                        openProfileSections.candidate ? "accordion-chevron--open" : ""
                      }`}
                      aria-hidden="true"
                    >
                      ▾
                    </span>
                  </button>
                  {openProfileSections.candidate ? (
                    <div className="accordion-body form-stack anim-panel" style={{ paddingTop: 14 }}>
                      <div className="two-col">
                        <div className="field">
                          <label htmlFor="profile-track">Role / Candidate track</label>
                          <select
                            id="profile-track"
                            className="select"
                            value={profileData.analyst_track}
                            onChange={(e) =>
                              setProfileData({ ...profileData, analyst_track: e.target.value })
                            }
                          >
                            <option value="Data Analyst">Data Analyst</option>
                            <option value="Candidate / Job Seeker">Candidate / Job Seeker</option>
                            <option value="Student / Researcher">Student / Researcher</option>
                            <option value="Business Operations">Business Operations</option>
                            <option value="Software Developer">Software Developer</option>
                          </select>
                        </div>

                        <div className="field">
                          <label htmlFor="profile-experience">Experience level</label>
                          <select
                            id="profile-experience"
                            className="select"
                            value={profileData.experience_level}
                            onChange={(e) =>
                              setProfileData({ ...profileData, experience_level: e.target.value })
                            }
                          >
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </select>
                        </div>
                      </div>

                      <div className="two-col">
                        <div className="field">
                          <label htmlFor="profile-goal">Primary goal</label>
                          <select
                            id="profile-goal"
                            className="select"
                            value={profileData.primary_goal}
                            onChange={(e) =>
                              setProfileData({ ...profileData, primary_goal: e.target.value })
                            }
                          >
                            <option value="Explore & clean data">Explore & clean data</option>
                            <option value="Generate Python scripts">Generate Python scripts</option>
                            <option value="Write SQL queries">Write SQL queries</option>
                            <option value="Build visual reports">Build visual reports</option>
                          </select>
                        </div>

                        <div className="field">
                          <label htmlFor="profile-style">Personality / Work style</label>
                          <select
                            id="profile-style"
                            className="select"
                            value={profileData.work_style}
                            onChange={(e) =>
                              setProfileData({ ...profileData, work_style: e.target.value })
                            }
                          >
                            <option value="Detail-oriented">Detail-oriented</option>
                            <option value="Visual thinker">Visual thinker</option>
                            <option value="Fast explorer">Fast explorer</option>
                            <option value="Methodical reviewer">Methodical reviewer</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* 3. Analysis & Code preferences dropdown */}
                <section className="accordion-card">
                  <button
                    type="button"
                    className="accordion-trigger"
                    aria-expanded={openProfileSections.preferences}
                    onClick={() => toggleProfileSection("preferences")}
                  >
                    <div>
                      <div className="card-title">Analysis & Code preferences</div>
                      <div className="card-subtitle">Default code language and answer detail</div>
                    </div>
                    <span
                      className={`accordion-chevron ${
                        openProfileSections.preferences ? "accordion-chevron--open" : ""
                      }`}
                      aria-hidden="true"
                    >
                      ▾
                    </span>
                  </button>
                  {openProfileSections.preferences ? (
                    <div className="accordion-body form-stack anim-panel" style={{ paddingTop: 14 }}>
                      <div className="two-col">
                        <div className="field">
                          <label htmlFor="profile-lang">Default code language</label>
                          <select
                            id="profile-lang"
                            className="select"
                            value={profileData.preferred_language}
                            onChange={(e) =>
                              setProfileData({ ...profileData, preferred_language: e.target.value })
                            }
                          >
                            <option value="python">Python (pandas & matplotlib)</option>
                            <option value="sql">SQL</option>
                          </select>
                        </div>

                        <div className="field">
                          <label htmlFor="profile-explain">Explanation style</label>
                          <select
                            id="profile-explain"
                            className="select"
                            value={profileData.explanation_style}
                            onChange={(e) =>
                              setProfileData({ ...profileData, explanation_style: e.target.value })
                            }
                          >
                            <option value="Concise">Concise</option>
                            <option value="Step-by-step">Step-by-step</option>
                            <option value="Detailed">Detailed</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>

                <div>
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? "Saving..." : "Save profile changes"}
                  </button>
                </div>
              </form>

              {/* 4. Security & Password dropdown */}
              <section className="accordion-card">
                <button
                  type="button"
                  className="accordion-trigger"
                  aria-expanded={openProfileSections.security}
                  onClick={() => toggleProfileSection("security")}
                >
                  <div>
                    <div className="card-title">Security & Password</div>
                    <div className="card-subtitle">
                      Account role: {user.role} · Joined {formatDateTime(user.created_at)}
                    </div>
                  </div>
                  <span
                    className={`accordion-chevron ${
                      openProfileSections.security ? "accordion-chevron--open" : ""
                    }`}
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>
                {openProfileSections.security ? (
                  <div className="accordion-body anim-panel" style={{ paddingTop: 14 }}>
                    <form className="form-stack" onSubmit={handleChangePassword}>
                      <div className="two-col">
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
                      </div>
                      <div>
                        <button type="submit" className="btn btn-secondary" disabled={savingPassword}>
                          {savingPassword ? "Updating..." : "Update password"}
                        </button>
                      </div>
                    </form>
                  </div>
                ) : null}
              </section>
            </div>
          );
        })() : activeTab === "projects" ? (
          <ProjectsReportsPanel
            projects={projects}
            datasets={datasets}
            history={history}
            activeDatasetId={selectedId}
            onProjectsChanged={loadProjects}
            onOpenDataset={(dsId) => {
              setSelectedId(dsId);
              setActiveTab("data");
            }}
            notify={notify}
          />
        ) : activeTab === "history" ? (() => {
          const allTags = Array.from(
            new Set(history.flatMap((h) => h.tags || []))
          ).sort();
          const matchesFilters = (item) => {
            if (historyQuery.trim()) {
              const qLow = historyQuery.trim().toLowerCase();
              const hay = `${item.title || ""} ${item.prompt} ${item.response_text} ${item.dataset_name}`.toLowerCase();
              if (!hay.includes(qLow)) return false;
            }
            if (historyTagFilter && !(item.tags || []).includes(historyTagFilter)) {
              return false;
            }
            if (historyProjectFilter && String(item.project_id || "") !== historyProjectFilter) {
              return false;
            }
            return true;
          };

          const filteredHistory = history.filter(matchesFilters);
          const analysisHistory = filteredHistory.filter((item) => item.kind !== "code");
          const codeHistory = filteredHistory.filter((item) => item.kind === "code");
          const visibleItems = historyTab === "code" ? codeHistory : analysisHistory;
          const openedItem =
            visibleItems.find((item) => item.id === selectedHistoryId) || null;

          const openHistoryItem = (item) => {
            if (openedItem?.id === item.id) {
              setSelectedHistoryId(null);
              return;
            }
            setSelectedHistoryId(item.id);
            setEditingTitle(item.title || item.prompt);
            setEditingTags((item.tags || []).join(", "));
            setEditingProjectId(item.project_id ? String(item.project_id) : "");
          };

          const formatFileLabel = (item) => {
            if (item.title) return item.title;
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
                      Search, rename, tag, and link saved analyses to datasets or projects.
                    </p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={loadHistory}>
                    <IconRefresh size={14} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                  <input
                    type="search"
                    className="input"
                    style={{ flex: "1 1 220px" }}
                    placeholder="Search analyses, code, or datasets..."
                    aria-label="Search history"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                  />
                  <select
                    className="select"
                    aria-label="Filter by tag"
                    style={{ width: "auto", minWidth: 150 }}
                    value={historyTagFilter}
                    onChange={(e) => setHistoryTagFilter(e.target.value)}
                  >
                    <option value="">All tags</option>
                    {allTags.map((t) => (
                      <option key={t} value={t}>
                        #{t}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    aria-label="Filter by project"
                    style={{ width: "auto", minWidth: 170 }}
                    value={historyProjectFilter}
                    onChange={(e) => setHistoryProjectFilter(e.target.value)}
                  >
                    <option value="">All projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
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
                        ? "No matching code files"
                        : "No matching analysis entries"}
                    </h3>
                    <p>
                      {history.length === 0
                        ? "Ask a question or generate code to see your saved entries here."
                        : "Try clearing your search or filter selections."}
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
                            onClick={() => openHistoryItem(item)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openHistoryItem(item);
                              }
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                              <span className="history-file-icon" aria-hidden="true">
                                {item.kind === "code" ? <IconCode size={15} /> : <IconMessage size={15} />}
                              </span>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div className={`history-file-title ${item.kind === "code" && !item.title ? "mono" : ""}`}>
                                  {formatFileLabel(item)}
                                </div>
                                <div className="history-file-meta">
                                  {item.dataset_name}
                                  {item.project_name ? ` · ${item.project_name}` : ""}
                                  {item.tags?.length ? ` · ${item.tags.map((t) => `#${t}`).join(" ")}` : ""}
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
                            Click any item on the left to view its details, rename or tag it, or link it to a project.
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
                              {openedItem.dataset_id ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setSelectedId(openedItem.dataset_id);
                                    setActiveTab("data");
                                  }}
                                >
                                  Open {openedItem.dataset_name}
                                </button>
                              ) : (
                                <span className="muted" style={{ fontSize: 12.5 }}>
                                  {openedItem.dataset_name}
                                </span>
                              )}
                              {openedItem.project_name ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setActiveTab("projects")}
                                >
                                  Project: {openedItem.project_name}
                                </button>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setSelectedHistoryId(null)}
                            >
                              Close
                            </button>
                          </div>

                          <div
                            className="card"
                            style={{ padding: 12, marginBottom: 12, background: "var(--surface)" }}
                          >
                            <div className="two-col" style={{ gap: 10 }}>
                              <div className="field">
                                <label htmlFor="hist-rename">Title</label>
                                <input
                                  id="hist-rename"
                                  className="input"
                                  style={{ padding: "7px 10px", fontSize: 13 }}
                                  value={editingTitle}
                                  onChange={(e) => setEditingTitle(e.target.value)}
                                />
                              </div>
                              <div className="field">
                                <label htmlFor="hist-tags">Tags (comma-separated)</label>
                                <input
                                  id="hist-tags"
                                  className="input"
                                  style={{ padding: "7px 10px", fontSize: 13 }}
                                  value={editingTags}
                                  onChange={(e) => setEditingTags(e.target.value)}
                                  placeholder="revenue, q2, cleaned"
                                />
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginTop: 8, flexWrap: "wrap" }}>
                              <div className="field" style={{ flex: "1 1 180px" }}>
                                <label htmlFor="hist-project">Linked project</label>
                                <select
                                  id="hist-project"
                                  className="select"
                                  style={{ padding: "7px 10px", fontSize: 13 }}
                                  value={editingProjectId}
                                  onChange={(e) => setEditingProjectId(e.target.value)}
                                >
                                  <option value="">No project</option>
                                  {projects.map((p) => (
                                    <option key={p.id} value={String(p.id)}>
                                      {p.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={savingHistoryMeta}
                                onClick={() => handleSaveHistoryMeta(openedItem.id)}
                              >
                                {savingHistoryMeta ? "Saving..." : "Save details"}
                              </button>
                            </div>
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
              ) : activeTab === "clean" ? (
                <CleaningPanel
                  dataset={activeDataset}
                  notify={notify}
                  onCleanedDatasetCreated={(created) => {
                    setDatasets((prev) => [created.dataset, ...prev]);
                    setSelectedId(created.dataset.id);
                    setDetail({ dataset: created.dataset, profile: created.profile });
                    setActiveTab("data");
                  }}
                />
              ) : activeTab === "explore" ? (
                <ExplorePanel
                  dataset={activeDataset}
                  profile={profile}
                  projects={projects}
                  onSaveChartToProject={handleSaveChartToProject}
                  notify={notify}
                />
              ) : activeTab === "compare" ? (
                <ComparePanel datasets={datasets} activeDatasetId={selectedId} />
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

                      <div
                        className="card"
                        style={{ background: "var(--surface-elevated)", padding: 14 }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>
                          Model &amp; privacy controls
                        </div>
                        <div className="form-stack" style={{ gap: 10 }}>
                          <label className="checkbox-row">
                            <input
                              type="checkbox"
                              checked={localOnly}
                              onChange={(e) => setLocalOnly(e.target.checked)}
                            />
                            <span>
                              <strong>Local-only mode</strong> — skip Ollama completely and use built-in deterministic summaries / starter templates only.
                            </span>
                          </label>

                          {!localOnly ? (
                            <>
                              <label className="checkbox-row">
                                <input
                                  type="checkbox"
                                  checked={includeSample}
                                  onChange={(e) => setIncludeSample(e.target.checked)}
                                />
                                <span>
                                  Include sample rows when querying local Ollama (uncheck to send column names and summary statistics only).
                                </span>
                              </label>
                              {includeSample ? (
                                <div className="field" style={{ maxWidth: 320 }}>
                                  <label htmlFor="sample-rows-range">
                                    Sample rows sent to Ollama: <strong>{Math.min(sampleRows, ollama?.sample_rows_cap ?? 8)}</strong> (max {ollama?.sample_rows_cap ?? 8})
                                  </label>
                                  <input
                                    id="sample-rows-range"
                                    type="range"
                                    min={0}
                                    max={ollama?.sample_rows_cap ?? 8}
                                    value={Math.min(sampleRows, ollama?.sample_rows_cap ?? 8)}
                                    onChange={(e) => setSampleRows(Number(e.target.value))}
                                  />
                                </div>
                              ) : null}
                            </>
                          ) : null}

                          {projects.length > 0 ? (
                            <div className="field" style={{ maxWidth: 320 }}>
                              <label htmlFor="save-to-project">Save to project (optional)</label>
                              <select
                                id="save-to-project"
                                className="select"
                                value={targetProjectId}
                                onChange={(e) => setTargetProjectId(e.target.value)}
                              >
                                <option value="">None (general history only)</option>
                                {projects.map((p) => (
                                  <option key={p.id} value={String(p.id)}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          <p className="field-hint">
                            What gets sent to Ollama:{" "}
                            {localOnly
                              ? "Nothing (local-only mode active)."
                              : `Prompt + column names/types + summary statistics${
                                  includeSample && sampleRows > 0
                                    ? ` + ${Math.min(sampleRows, ollama?.sample_rows_cap ?? 8)} sample row(s)`
                                    : " (no sample rows)"
                                } to ${ollama?.url || "http://localhost:11434"}.`}
                          </p>
                        </div>
                      </div>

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

      {photoLightboxOpen && user.avatar_url ? (
        <div
          className="dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Larger profile photo"
          onClick={() => setPhotoLightboxOpen(false)}
        >
          <div className="photo-lightbox-card dialog-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <strong style={{ fontSize: 15 }}>{user.full_name}</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPhotoLightboxOpen(false)}
              >
                Close
              </button>
            </div>
            <img
              src={user.avatar_url}
              alt={`${user.full_name}'s profile`}
              className="photo-lightbox-img"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
