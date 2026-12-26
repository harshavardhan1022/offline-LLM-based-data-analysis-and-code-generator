import React from "react";
import { IconAlert, IconCheck } from "./Icons";

export function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast ${toast.type === "error" ? "toast--error" : "toast--success"}`}
        >
          {toast.type === "error" ? <IconAlert size={16} /> : <IconCheck size={15} />}
          <span style={{ flex: 1 }}>{toast.message}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
          >
            Close
          </button>
        </div>
      ))}
    </div>
  );
}
