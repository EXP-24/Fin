import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { api } from "./api.js";
import { useLanguage } from "./i18n.jsx";
import Logo from "./components/Logo.jsx";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setUser(await api.me());
    } catch (err) {
      setUser(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  async function logout() {
    await api.logout();
    setUser(await api.me()); // continue as a fresh guest
  }

  return (
    <AuthContext.Provider value={{ user, setUser, loading, error, reload, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

/** Human-facing name and initials for the current identity. */
export function describeUser(user, tr) {
  if (!user || user.status !== "member") return { name: tr("Khách", "Guest"), sub: tr("Chưa đăng nhập", "Not signed in"), initials: "K" };
  const email = user.email || user.username || "";
  const name = user.display_name || email.split("@")[0] || email;
  const initials = name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "U";
  return { name, sub: email, initials };
}

export function FullScreenNote({ children }) {
  return (
    <div className="min-h-screen grid place-items-center bg-canvas p-6">
      <div className="flex flex-col items-center gap-4 text-center animate-fade-in">
        <Logo size={36} />
        {children}
      </div>
    </div>
  );
}

/** Waits for the identity (guest or member); guests may use the app. */
export function RequireAuth() {
  const { loading, error, reload } = useAuth();
  const { tr } = useLanguage();
  if (loading) {
    return (
      <FullScreenNote>
        <p role="status" className="text-sm text-muted">{tr("Đang tải…", "Loading…")}</p>
      </FullScreenNote>
    );
  }
  if (error) {
    return (
      <FullScreenNote>
        <p role="alert" className="max-w-sm text-sm text-ink-soft">
          {tr("Không kết nối được máy chủ.", "Can't reach the server.")} <span className="text-muted">{error}</span>
        </p>
        <button type="button" onClick={reload} className="btn-primary">{tr("Thử lại", "Try again")}</button>
      </FullScreenNote>
    );
  }
  return <Outlet />;
}
