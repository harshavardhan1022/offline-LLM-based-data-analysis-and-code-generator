import React, { useRef, useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { IconAlert, IconShield } from "../components/Icons";
import { apiRequest } from "../lib/api";

export function AdminAuthPage({ theme, onToggleTheme, onAuthenticated, onBackToUserLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [centerOffset, setCenterOffset] = useState(null);
  const cardRef = useRef(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await apiRequest("/api/auth/admin/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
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
          onAuthenticated(data.user, "admin");
        }, 300);
        return;
      }

      onAuthenticated(data.user, "admin");
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page admin-theme">
      <header className="auth-header">
        <BrandMark admin subtitle="System administration" />
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main id="main-content" className="auth-main anim-auth-enter">
        <section className={`auth-intro ${centerOffset ? "auth-intro--leaving" : ""}`}>
          <span className="badge badge--admin" style={{ marginBottom: 14 }}>
            <IconShield size={13} />
            Administrator portal
          </span>
          <h1>Keep your local workspace healthy and safe.</h1>
          <p>
            Manage user account status, verify local Ollama availability, adjust safe file limits,
            and review an auditable log of administrative actions.
          </p>
          <div className="banner banner--admin" style={{ maxWidth: 460 }}>
            <span>
              Privacy boundary: administrator views never display uploaded dataset contents, raw
              rows, or user passwords.
            </span>
          </div>
        </section>

        <section
          ref={cardRef}
          className={`auth-card ${centerOffset ? "auth-card--centering" : ""}`}
          style={
            centerOffset
              ? { transform: `translate3d(${centerOffset.x}px, ${centerOffset.y}px, 0)` }
              : undefined
          }
          aria-labelledby="admin-auth-heading"
        >
          <h2 id="admin-auth-heading">Administrator sign-in</h2>
          <p className="muted" style={{ fontSize: 13.5, marginBottom: 18 }}>
            Sign in with an account that has the administrator role.
          </p>

          {error ? (
            <div className="banner banner--error" role="alert" style={{ marginBottom: 16 }}>
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="admin-email">Administrator email</label>
              <input
                id="admin-email"
                className="input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@local.test"
              />
            </div>

            <div className="field">
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                className="input"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-admin btn-block" disabled={submitting}>
              {submitting ? <span className="spinner" aria-hidden="true" /> : null}
              <span>{submitting ? "Verifying..." : "Sign in to admin dashboard"}</span>
            </button>
          </form>

          <div className="auth-footer-link">
            <span>Not an administrator?</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToUserLogin}>
              Back to user sign-in
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
