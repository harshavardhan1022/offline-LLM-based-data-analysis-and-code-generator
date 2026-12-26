import React from "react";
import { IconBarChart, IconShield } from "./Icons";

export function AuthTransition({ transition }) {
  if (!transition) return null;
  const isAdmin = transition.portal === "admin";
  return (
    <div className="auth-transition-veil" aria-live="polite" role="status">
      <div className={`auth-transition-card ${isAdmin ? "auth-transition-card--admin" : ""}`}>
        <div className={`brand-mark ${isAdmin ? "brand-mark--admin" : ""}`} aria-hidden="true">
          {isAdmin ? <IconShield size={18} /> : <IconBarChart size={18} />}
        </div>
        <div className="auth-transition-label">{transition.label}</div>
        <div className="auth-transition-bar" aria-hidden="true">
          <span />
        </div>
      </div>
    </div>
  );
}
