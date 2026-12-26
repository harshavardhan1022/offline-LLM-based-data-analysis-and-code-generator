import React, { useState } from "react";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { IconAlert, IconCheck } from "../components/Icons";
import { apiRequest } from "../lib/api";

export function SetupPage({ theme, onToggleTheme, onComplete }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please enter the same password twice.");
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest("/api/auth/setup", {
        method: "POST",
        body: { full_name: fullName.trim(), email: email.trim(), password },
      });
      onComplete(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page admin-theme">
      <header className="auth-header">
        <BrandMark admin subtitle="First-run setup" />
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main id="main-content" className="auth-main anim-auth-enter">
        <section className="auth-intro">
          <span className="badge badge--admin" style={{ marginBottom: 14 }}>
            Initial setup
          </span>
          <h1>Create your administrator account</h1>
          <p>
            No default credentials are built into this app. Set up the first administrator account
            to manage local users, check Ollama status, and control safe workspace limits.
          </p>
          <ul className="feature-list">
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>Passwords are stored only as salted scrypt hashes on this machine.</span>
            </li>
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>This setup step locks automatically as soon as the first admin exists.</span>
            </li>
            <li>
              <span className="feature-dot">
                <IconCheck size={13} />
              </span>
              <span>Administrators never see uploaded dataset contents or user credentials.</span>
            </li>
          </ul>
        </section>

        <section className="auth-card" aria-labelledby="setup-heading">
          <h2 id="setup-heading">Set up administrator</h2>
          <p className="muted" style={{ fontSize: 13.5, marginBottom: 18 }}>
            Choose a strong password with at least 8 characters, including a letter and a number or symbol.
          </p>

          {error ? (
            <div className="banner banner--error" role="alert" style={{ marginBottom: 16 }}>
              <IconAlert size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="setup-name">Full name</label>
              <input
                id="setup-name"
                className="input"
                type="text"
                autoComplete="name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jordan Ellis"
              />
            </div>

            <div className="field">
              <label htmlFor="setup-email">Email address</label>
              <input
                id="setup-email"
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
              <label htmlFor="setup-password">Password</label>
              <input
                id="setup-password"
                className="input"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="setup-confirm">Confirm password</label>
              <input
                id="setup-confirm"
                className="input"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-admin btn-block" disabled={submitting}>
              {submitting ? <span className="spinner" aria-hidden="true" /> : null}
              <span>{submitting ? "Creating account..." : "Create administrator & continue"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
