import React, { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AuthTransition } from "./components/AuthTransition";
import { ToastContainer } from "./components/Toast";
import { SetupPage } from "./pages/SetupPage";
import { UserAuthPage } from "./pages/UserAuthPage";
import { AdminAuthPage } from "./pages/AdminAuthPage";
import { UserWorkspace } from "./pages/UserWorkspace";
import { AdminDashboard } from "./pages/AdminDashboard";
import { WelcomePage } from "./pages/WelcomePage";
import { apiRequest } from "./lib/api";
import { applyTheme, getInitialTheme, hasSavedThemePreference } from "./lib/theme";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [allowRegistration, setAllowRegistration] = useState(true);
  const [maintenanceNotice, setMaintenanceNotice] = useState("");
  const [maxUploadMb, setMaxUploadMb] = useState(10);
  const [user, setUser] = useState(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [authPortal, setAuthPortal] = useState(() =>
    window.location.pathname.startsWith("/admin") ? "admin" : "user"
  );
  const [transition, setTransition] = useState(null);
  const [toasts, setToasts] = useState([]);
  const transitionTimer = useRef(null);

  const notify = useCallback((message, type = "success") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Listen to OS color-scheme changes only when the user hasn't picked a manual theme
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (event) => {
      if (!hasSavedThemePreference()) {
        setTheme(event.matches ? "dark" : "light");
      }
    };
    mq.addEventListener?.("change", listener);
    return () => mq.removeEventListener?.("change", listener);
  }, []);

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    const reduced = prefersReducedMotion();

    if (
      !reduced &&
      typeof document !== "undefined" &&
      typeof document.startViewTransition === "function"
    ) {
      document.startViewTransition(() => {
        document.documentElement.setAttribute("data-theme", next);
        flushSync(() => {
          setTheme(next);
        });
        applyTheme(next);
      });
      return;
    }

    setTheme(next);
    applyTheme(next);
  };

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setBootError("");
    try {
      const data = await apiRequest("/api/auth/status");
      setNeedsSetup(data.needs_setup);
      setAllowRegistration(data.allow_registration);
      setMaintenanceNotice(data.maintenance_notice || "");
      setMaxUploadMb(data.max_upload_mb || 10);
      setUser(data.user || null);
    } catch (err) {
      setBootError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const onPopState = () => {
      setAuthPortal(window.location.pathname.startsWith("/admin") ? "admin" : "user");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const runAuthTransition = (mode, portal, label, afterSwap) => {
    if (transitionTimer.current) window.clearTimeout(transitionTimer.current);
    if (prefersReducedMotion()) {
      afterSwap();
      return;
    }
    const totalMs = mode === "logout" ? 1380 : 1080;
    const swapAtMs = mode === "logout" ? 680 : 480;
    setTransition({ mode, portal, label });
    window.setTimeout(() => {
      afterSwap();
    }, swapAtMs);
    transitionTimer.current = window.setTimeout(() => {
      setTransition(null);
    }, totalMs);
  };

  const handleSetupComplete = (createdAdmin) => {
    runAuthTransition("login", "admin", "Preparing admin dashboard...", () => {
      setNeedsSetup(false);
      setUser(createdAdmin);
      setShowWelcome(true);
      window.history.replaceState({}, "", "/admin");
    });
  };

  const handleAuthenticated = (authenticatedUser, portal) => {
    const label =
      portal === "admin"
        ? "Opening administrator console..."
        : "Signing you in...";
    runAuthTransition("login", portal, label, () => {
      setUser(authenticatedUser);
      setShowWelcome(true);
      window.history.replaceState({}, "", portal === "admin" ? "/admin" : "/");
    });
  };

  const handleLogout = async () => {
    const portal = user?.portal === "admin" ? "admin" : "user";
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear local state regardless
    }
    runAuthTransition("logout", portal, "Signing out...", () => {
      setUser(null);
      setShowWelcome(false);
      setAuthPortal(portal);
      window.history.replaceState({}, "", portal === "admin" ? "/admin" : "/");
    });
  };

  const navigatePortal = (portal) => {
    setAuthPortal(portal);
    window.history.pushState({}, "", portal === "admin" ? "/admin" : "/");
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <div style={{ textAlign: "center" }}>
          <span className="spinner" aria-hidden="true" />
          <p className="muted" style={{ marginTop: 10, fontSize: 14 }}>
            Starting Local Data Analyst...
          </p>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="loading-screen" style={{ padding: 24 }}>
        <div className="auth-card auth-card--single" style={{ textAlign: "center" }}>
          <h2>Could not connect to the local server</h2>
          <p className="secondary" style={{ margin: "10px 0 18px", fontSize: 14 }}>
            {bootError}
          </p>
          <button type="button" className="btn btn-primary" onClick={fetchStatus}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  let view;
  if (needsSetup) {
    view = (
      <SetupPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onComplete={handleSetupComplete}
      />
    );
  } else if (user && showWelcome) {
    view = (
      <WelcomePage
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onContinue={() => setShowWelcome(false)}
        onLogout={handleLogout}
      />
    );
  } else if (user && user.portal === "admin" && user.role === "admin") {
    view = (
      <AdminDashboard
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
        onSettingsChanged={(next) => {
          setAllowRegistration(Boolean(next.allow_registration));
          setMaintenanceNotice(next.maintenance_notice || "");
          setMaxUploadMb(Number(next.max_upload_mb) || 10);
        }}
        notify={notify}
      />
    );
  } else if (user) {
    view = (
      <UserWorkspace
        user={user}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
        onUserUpdated={setUser}
        maxUploadMb={maxUploadMb}
        notify={notify}
      />
    );
  } else if (authPortal === "admin") {
    view = (
      <AdminAuthPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={handleAuthenticated}
        onBackToUserLogin={() => navigatePortal("user")}
      />
    );
  } else {
    view = (
      <UserAuthPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        allowRegistration={allowRegistration}
        maintenanceNotice={maintenanceNotice}
        onAuthenticated={handleAuthenticated}
        onOpenAdminLogin={() => navigatePortal("admin")}
      />
    );
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {view}
      <AuthTransition transition={transition} />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
