import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar.jsx";
import Icon from "./components/Icon.jsx";
import Logo from "./components/Logo.jsx";
import GuestPromptModal from "./components/GuestPromptModal.jsx";
import { useLanguage } from "./i18n.jsx";

/** App shell: sidebar on the left (a drawer on phones), the page on the right. */
export default function App() {
  const { tr } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setDrawerOpen(false), [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-ink">
      <Sidebar open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 md:hidden">
          <button type="button" onClick={() => setDrawerOpen(true)} className="btn-icon" aria-label={tr("Mở menu", "Open menu")}>
            <Icon name="menu" size={20} />
          </button>
          <Logo size={24} withName />
        </div>
        <main className="min-h-0 flex-1">
          <Outlet />
        </main>
      </div>
      <GuestPromptModal />
    </div>
  );
}
