import React from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { IconArrowRight } from "../components/Icons";

export function WelcomePage({ user, theme, onToggleTheme, onContinue, onLogout }) {
  const isAdmin = user.portal === "admin" && user.role === "admin";
  const initials = (user.full_name || user.email || "U")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className={`auth-page ${isAdmin ? "admin-theme" : ""}`}>
      <header className="auth-header">
        <BrandMark
          admin={isAdmin}
          subtitle={isAdmin ? "System administration" : "Local-first data workspace"}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      <main
        id="main-content"
        className="workspace-container"
        style={{ display: "grid", placeItems: "center", flex: 1 }}
      >
        <section
          className="auth-card auth-card--single anim-workspace-enter"
          style={{ textAlign: "center", padding: "36px 28px" }}
          aria-labelledby="welcome-heading"
        >
          <div style={{ display: "grid", justifyItems: "center", gap: 14 }}>
            <div
              className="avatar-circle"
              style={
                isAdmin
                  ? {
                      background: "var(--admin-accent-soft)",
                      borderColor: "var(--admin-accent-border)",
                      color: "var(--admin-accent)",
                    }
                  : undefined
              }
            >
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={`${user.full_name}'s profile`} />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <span className={`badge ${isAdmin ? "badge--admin" : "badge--accent"}`}>
              {isAdmin ? "Administrator" : user.profile_data?.analyst_track || "Workspace ready"}
            </span>

            <h1 id="welcome-heading" style={{ fontSize: 28, fontWeight: 700 }}>
              Welcome, {user.full_name}
            </h1>

            <p className="secondary" style={{ maxWidth: "38ch", fontSize: 15 }}>
              {isAdmin
                ? "Your administrator console is ready to manage accounts, Ollama status, and workspace settings."
                : "Your local data workspace is ready. Upload a dataset, explore charts, or generate Python and SQL code."}
            </p>

            <div style={{ marginTop: 8, width: "100%", maxWidth: 280 }}>
              <button
                type="button"
                className={`btn ${isAdmin ? "btn-admin" : "btn-primary"} btn-block`}
                onClick={onContinue}
              >
                <span>{isAdmin ? "Open admin dashboard" : "Open workspace"}</span>
                <IconArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
