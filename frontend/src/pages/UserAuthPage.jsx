import React, { useEffect, useRef, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { IconAlert, IconCheck, IconLock, IconUser } from "../components/Icons";
import { apiRequest } from "../lib/api";

export function UserAuthPage({
  theme,
  onToggleTheme,
  allowRegistration,
  maintenanceNotice,
  onAuthenticated,
  onOpenAdminLogin,
}) {
  const [mode, setMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState("");
  const avatarInputRef = useRef(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [centerOffset, setCenterOffset] = useState(null);
  const cardRef = useRef(null);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
  };

  const handlePickAvatar = (file) => {
    if (!file) return;
    setError("");
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["png", "jpg", "jpeg", "webp"].includes(ext)) {
      setError("Profile photo must be a PNG, JPG, or WEBP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Profile photo must be 2 MB or smaller.");
      return;
    }
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearAvatar = () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(null);
    setAvatarPreviewUrl("");
    if (avatarInputRef.current) avatarInputRef.current.value = "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body =
        mode === "register"
          ? { full_name: fullName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };
      let data = await apiRequest(endpoint, { method: "POST", body });

      if (mode === "register" && avatarFile) {
        try {
          const formData = new FormData();
          formData.append("file", avatarFile);
          data = await apiRequest("/api/auth/avatar", {
            method: "POST",
            body: formData,
            isFormData: true,
          });
        } catch {
          // Account was created; user can retry photo upload inside Profile
        }
      }

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!reduced && cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        const dx = Math.round(window.innerWidth / 2 - (rect.left + rect.width / 2));
        const dy = Math.round(window.innerHeight / 2 - (rect.top + rect.height / 2));
        setCenterOffset({ x: dx, y: dy });
        window.setTimeout(() => {
          onAuthenticated(data.user, "user");
        }, 300);
        return;
      }

      onAuthenticated(data.user, "user");
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <header className="auth-header">
        <BrandMark subtitle="Local-first data workspace" />
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main id="main-content" className="auth-main anim-auth-enter">
        <section className={`auth-intro ${centerOffset ? "auth-intro--leaving" : ""}`}>
          <h1>Explore your data privately on your own machine.</h1>
          <p>
            Upload spreadsheets or tables, read clear summaries, ask questions in plain language,
            and generate Python or SQL analysis code to review and download.
          </p>
          <ul className="feature-list">
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>Your uploaded files stay inside local storage on this computer.</span>
            </li>
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>Built-in previews, statistics, and starter code work even without Ollama.</span>
            </li>
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>Generated code is displayed for review and is never executed by the app.</span>
            </li>
          </ul>
        </section>

        <section
          ref={cardRef}
          className={`auth-card ${centerOffset ? "auth-card--centering" : ""}`}
          style={
            centerOffset
              ? { transform: `translate3d(${centerOffset.x}px, ${centerOffset.y}px, 0)` }
              : undefined
          }
          aria-labelledby="user-auth-heading"
        >
          <h2 id="user-auth-heading">
            {mode === "register" ? "Create an account" : "Welcome back"}
          </h2>
          <p className="muted" style={{ fontSize: 13.5 }}>
            {mode === "register"
              ? "Set up a personal workspace to keep your datasets and history organized."
              : "Sign in to open your datasets, summaries, and saved analysis history."}
          </p>

          {maintenanceNotice ? (
            <div className="banner banner--warning" role="status" style={{ marginTop: 14 }}>
              <IconAlert size={16} />
              <span>{maintenanceNotice}</span>
            </div>
          ) : null}

          {allowRegistration ? (
            <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                className="auth-tab"
                aria-selected={mode === "login"}
                onClick={() => switchMode("login")}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                className="auth-tab"
                aria-selected={mode === "register"}
                onClick={() => switchMode("register")}
              >
                Create account
              </button>
            </div>
          ) : (
            <div className="banner banner--info" style={{ margin: "16px 0" }}>
              <IconLock size={15} />
              <span>Self-registration is currently turned off by the administrator.</span>
            </div>
          )}

          {error ? (
            <div className="banner banner--error" role="alert" style={{ marginBottom: 14 }}>
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit}>
            {mode === "register" && allowRegistration ? (
              <>
                <div className="field">
                  <label htmlFor="user-name">Full name</label>
                  <input
                    id="user-name"
                    className="input"
                    type="text"
                    autoComplete="name"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sam Patel"
                  />
                </div>

                <div className="field">
                  <label htmlFor="signup-avatar">Profile photo (optional)</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <div className="signup-avatar-preview" aria-hidden="true">
                      {avatarPreviewUrl ? (
                        <img src={avatarPreviewUrl} alt="Selected profile preview" />
                      ) : (
                        <IconUser size={18} />
                      )}
                    </div>
                    <input
                      ref={avatarInputRef}
                      id="signup-avatar"
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp"
                      style={{ display: "none" }}
                      onChange={(e) => handlePickAvatar(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      {avatarPreviewUrl ? "Change photo" : "Choose photo"}
                    </button>
                    {avatarPreviewUrl ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleClearAvatar}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <span className="field-hint">PNG, JPG, or WEBP up to 2 MB.</span>
                </div>
              </>
            ) : null}

            <div className="field">
              <label htmlFor="user-email">Email address</label>
              <input
                id="user-email"
                className="input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="field">
              <label htmlFor="user-password">Password</label>
              <input
                id="user-password"
                className="input"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
                minLength={mode === "register" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === "register" ? (
                <span className="field-hint">
                  Use at least 8 characters with a letter and a number or symbol.
                </span>
              ) : null}
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? <span className="spinner" aria-hidden="true" /> : null}
              <span>
                {submitting
                  ? mode === "register"
                    ? "Creating account..."
                    : "Signing in..."
                  : mode === "register"
                  ? "Create account"
                  : "Sign in"}
              </span>
            </button>
          </form>

          <div className="auth-footer-link">
            <span>Managing this instance?</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenAdminLogin}>
              Administrator sign-in
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
