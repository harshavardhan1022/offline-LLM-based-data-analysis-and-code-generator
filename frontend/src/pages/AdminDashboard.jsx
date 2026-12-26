import React, { useCallback, useEffect, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconLogOut,
  IconRefresh,
  IconSettings,
  IconShield,
  IconUsers,
} from "../components/Icons";
import { apiRequest, formatBytes, formatDateTime } from "../lib/api";

export function AdminDashboard({ user, theme, onToggleTheme, onLogout, onSettingsChanged, notify }) {
  const [activeTab, setActiveTab] = useState("overview");
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [settingsForm, setSettingsForm] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [userActionTarget, setUserActionTarget] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, us, au] = await Promise.all([
        apiRequest("/api/admin/overview"),
        apiRequest("/api/admin/users"),
        apiRequest("/api/admin/audit"),
      ]);
      setOverview(ov);
      setSettingsForm(ov.settings);
      setUsers(us.users);
      setLogs(au.logs);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleUserStatus = async () => {
    if (!userActionTarget) return;
    const nextActive = !userActionTarget.is_active;
    const targetId = userActionTarget.id;
    setUserActionTarget(null);
    try {
      const data = await apiRequest(`/api/admin/users/${targetId}`, {
        method: "PATCH",
        body: { is_active: nextActive },
      });
      setUsers((prev) => prev.map((u) => (u.id === targetId ? data.user : u)));
      notify(nextActive ? "Account reactivated." : "Account deactivated.", "success");
      const au = await apiRequest("/api/admin/audit");
      setLogs(au.logs);
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleSaveSettings = async (event) => {
    event.preventDefault();
    if (!settingsForm) return;
    setSettingsError("");
    setSavingSettings(true);
    try {
      const data = await apiRequest("/api/admin/settings", {
        method: "PATCH",
        body: {
          allow_registration: Boolean(settingsForm.allow_registration),
          max_upload_mb: Number(settingsForm.max_upload_mb),
          ollama_url: settingsForm.ollama_url,
          ollama_default_model: settingsForm.ollama_default_model,
          ollama_sample_rows: Number(settingsForm.ollama_sample_rows),
          maintenance_notice: settingsForm.maintenance_notice,
        },
      });
      setSettingsForm(data.settings);
      if (onSettingsChanged) onSettingsChanged(data.settings);
      notify("Settings saved.", "success");
      loadAll();
    } catch (err) {
      setSettingsError(err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="app-shell admin-theme anim-admin-enter">
      <header className="topbar">
        <div className="topbar-inner">
          <BrandMark admin subtitle={`Signed in as ${user.full_name}`} />
          <div className="topbar-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll}>
              <IconRefresh size={14} />
              <span>Refresh</span>
            </button>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
              <IconLogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="workspace-shell">
        <nav className="side-nav" aria-label="Administrator sections">
          <div className="side-nav-label">Administration</div>
          <button
            type="button"
            className={`nav-tab ${activeTab === "overview" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <IconShield size={15} />
            <span>System Health</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "users" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("users")}
          >
            <IconUsers size={15} />
            <span>Users ({users.length})</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "settings" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <IconSettings size={15} />
            <span>App Settings</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "audit" ? "nav-tab--active" : ""}`}
            onClick={() => setActiveTab("audit")}
          >
            <IconClock size={15} />
            <span>Audit Log</span>
          </button>
        </nav>

        <main id="main-content" className="workspace-content">

        <div className="banner banner--admin" style={{ marginBottom: 20 }}>
          <IconShield size={16} />
          <span>
            Privacy boundary active: administrator views show only account metadata, system health,
            and audit events. Uploaded dataset contents, prompts, and credentials are never exposed.
          </span>
        </div>

        {loading && !overview ? (
          <section className="card" style={{ padding: 36, textAlign: "center" }}>
            <span className="spinner" aria-hidden="true" />
            <p className="muted" style={{ marginTop: 10 }}>
              Loading system status...
            </p>
          </section>
        ) : activeTab === "overview" && overview ? (
          <div className="stack-lg anim-panel">
            <section className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label">Total accounts</div>
                <div className="kpi-value">{overview.counts.total_users}</div>
                <div className="kpi-note">
                  {overview.counts.active_users} active · {overview.counts.admin_users} admin
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Stored datasets (count)</div>
                <div className="kpi-value">{overview.counts.datasets_metadata_only}</div>
                <div className="kpi-note">{formatBytes(overview.system.uploads_size_bytes)} total</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Saved analyses (count)</div>
                <div className="kpi-value">{overview.counts.analyses_metadata_only}</div>
                <div className="kpi-note">Metadata count only</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Database size</div>
                <div className="kpi-value">{formatBytes(overview.system.db_size_bytes)}</div>
                <div className="kpi-note">SQLite {overview.system.sqlite_version}</div>
              </div>
            </section>

            <div className="two-col">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Local Ollama status</h2>
                    <p className="card-subtitle">{overview.ollama.url}</p>
                  </div>
                  <span
                    className={`badge ${
                      overview.ollama.available && overview.ollama.model_ready
                        ? "badge--success"
                        : "badge--warning"
                    }`}
                  >
                    {overview.ollama.available && overview.ollama.model_ready ? (
                      <>
                        <IconCheck size={12} /> Ready
                      </>
                    ) : (
                      <>
                        <IconAlert size={12} /> Unavailable
                      </>
                    )}
                  </span>
                </div>
                <p className="secondary" style={{ fontSize: 14, marginBottom: 12 }}>
                  {overview.ollama.message}
                </p>
                <div className="field">
                  <span className="muted" style={{ fontSize: 13 }}>
                    Default model: <strong className="mono">{overview.ollama.selected_model}</strong>
                  </span>
                  <span className="muted" style={{ fontSize: 13 }}>
                    Installed models:{" "}
                    {overview.ollama.models.length > 0
                      ? overview.ollama.models.join(", ")
                      : "None detected"}
                  </span>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Runtime environment</h2>
                    <p className="card-subtitle">Local host information</p>
                  </div>
                </div>
                <div className="stack-md" style={{ gap: 8, fontSize: 14 }}>
                  <div>
                    <span className="muted">Python:</span>{" "}
                    <strong className="mono">{overview.system.python_version}</strong>
                  </div>
                  <div>
                    <span className="muted">SQLite:</span>{" "}
                    <strong className="mono">{overview.system.sqlite_version}</strong>
                  </div>
                  <div>
                    <span className="muted">Platform:</span>{" "}
                    <span className="mono" style={{ fontSize: 12.5 }}>
                      {overview.system.platform}
                    </span>
                  </div>
                  <div>
                    <span className="muted">Registration:</span>{" "}
                    <strong>
                      {overview.settings.allow_registration ? "Enabled" : "Disabled"}
                    </strong>
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : activeTab === "users" ? (
          <section className="card anim-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">User accounts</h2>
                <p className="card-subtitle">
                  Manage account status without accessing private user data.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Datasets</th>
                    <th>Analyses</th>
                    <th>Last sign-in</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((acct) => {
                    const isSelf = acct.id === user.id;
                    return (
                      <tr key={acct.id}>
                        <td style={{ fontWeight: 600 }}>{acct.full_name}</td>
                        <td className="mono" style={{ fontSize: 13 }}>
                          {acct.email}
                        </td>
                        <td>
                          <span className={`badge ${acct.role === "admin" ? "badge--admin" : ""}`}>
                            {acct.role}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${acct.is_active ? "badge--success" : "badge--danger"}`}
                          >
                            {acct.is_active ? "Active" : "Deactivated"}
                          </span>
                        </td>
                        <td>{acct.dataset_count}</td>
                        <td>{acct.analysis_count}</td>
                        <td className="muted" style={{ fontSize: 12.5 }}>
                          {formatDateTime(acct.last_login_at)}
                        </td>
                        <td>
                          {isSelf ? (
                            <span className="muted" style={{ fontSize: 12.5 }}>
                              Current session
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={`btn btn-sm ${
                                acct.is_active ? "btn-danger" : "btn-secondary"
                              }`}
                              onClick={() => setUserActionTarget(acct)}
                            >
                              {acct.is_active ? "Deactivate" : "Reactivate"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : activeTab === "settings" && settingsForm ? (
          <section className="card anim-panel" style={{ maxWidth: 680 }}>
            <div className="card-header">
              <div>
                <h2 className="card-title">Safe app settings</h2>
                <p className="card-subtitle">
                  Changes are persisted locally and recorded in the audit log.
                </p>
              </div>
            </div>
            {settingsError ? (
              <div className="banner banner--error" role="alert" style={{ marginBottom: 14 }}>
                <IconAlert size={16} />
                <span>{settingsError}</span>
              </div>
            ) : null}
            <form className="form-stack" onSubmit={handleSaveSettings}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.allow_registration)}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, allow_registration: e.target.checked })
                  }
                />
                <span>Allow new users to create accounts on the sign-in screen</span>
              </label>

              <div className="two-col">
                <div className="field">
                  <label htmlFor="setting-max-mb">Max upload size (MB)</label>
                  <input
                    id="setting-max-mb"
                    className="input"
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={settingsForm.max_upload_mb}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, max_upload_mb: e.target.value })
                    }
                  />
                  <span className="field-hint">Allowed range: 1 to 50 MB</span>
                </div>

                <div className="field">
                  <label htmlFor="setting-sample-rows">Max sample rows sent to Ollama</label>
                  <input
                    id="setting-sample-rows"
                    className="input"
                    type="number"
                    min={0}
                    max={25}
                    required
                    value={settingsForm.ollama_sample_rows}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, ollama_sample_rows: e.target.value })
                    }
                  />
                  <span className="field-hint">0 sends schema and summary statistics only.</span>
                </div>
              </div>

              <div className="field">
                <label htmlFor="setting-ollama-url">Local Ollama URL</label>
                <input
                  id="setting-ollama-url"
                  className="input mono"
                  type="url"
                  required
                  value={settingsForm.ollama_url}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, ollama_url: e.target.value })
                  }
                />
                <span className="field-hint">
                  Keep this pointed at a local address such as http://localhost:11434 to keep data offline.
                </span>
              </div>

              <div className="field">
                <label htmlFor="setting-ollama-model">Default Ollama model</label>
                <input
                  id="setting-ollama-model"
                  className="input mono"
                  required
                  value={settingsForm.ollama_default_model}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, ollama_default_model: e.target.value })
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="setting-notice">Optional notice banner on sign-in screen</label>
                <input
                  id="setting-notice"
                  className="input"
                  maxLength={300}
                  value={settingsForm.maintenance_notice || ""}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, maintenance_notice: e.target.value })
                  }
                  placeholder="Leave blank to hide"
                />
              </div>

              <div>
                <button type="submit" className="btn btn-admin" disabled={savingSettings}>
                  {savingSettings ? "Saving..." : "Save settings"}
                </button>
              </div>
            </form>
          </section>
        ) : (
          <section className="card anim-panel">
            <div className="card-header">
              <div>
                <h2 className="card-title">Audit log</h2>
                <p className="card-subtitle">Recent authentication, dataset metadata, and admin events.</p>
              </div>
            </div>
            {logs.length === 0 ? (
              <p className="muted">No audit events recorded yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Role</th>
                      <th>Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((entry) => (
                      <tr key={entry.id}>
                        <td className="muted" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>
                          {formatDateTime(entry.created_at)}
                        </td>
                        <td className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                          {entry.action}
                        </td>
                        <td className="mono" style={{ fontSize: 12.5 }}>
                          {entry.actor_email || "—"}
                        </td>
                        <td>{entry.actor_role || "—"}</td>
                        <td className="muted mono" style={{ fontSize: 12.5 }}>
                          {entry.target_type ? `${entry.target_type}${entry.target_id ? ` #${entry.target_id}` : ""}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        </main>
      </div>

      <ConfirmDialog
        open={Boolean(userActionTarget)}
        title={
          userActionTarget?.is_active ? "Deactivate user account?" : "Reactivate user account?"
        }
        description={
          userActionTarget
            ? userActionTarget.is_active
              ? `${userActionTarget.email} will be signed out immediately and blocked from signing in until reactivated.`
              : `${userActionTarget.email} will be allowed to sign in again.`
            : ""
        }
        confirmLabel={userActionTarget?.is_active ? "Deactivate" : "Reactivate"}
        destructive={Boolean(userActionTarget?.is_active)}
        onConfirm={handleToggleUserStatus}
        onCancel={() => setUserActionTarget(null)}
      />
    </div>
  );
}
