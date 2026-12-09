import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { api, notifySessionsChanged, SESSIONS_CHANGED } from "../api.js";
import { describeUser, useAuth } from "../auth.jsx";
import { relativeDay } from "../format.js";
import { useLanguage } from "../i18n.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import Icon from "./Icon.jsx";
import Logo from "./Logo.jsx";
import { useToast } from "./Toast.jsx";

export default function Sidebar({ open, onClose }) {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const confirm = useConfirm();
  const toast = useToast();
  const [sessions, setSessions] = useState(null);
  const person = describeUser(user, tr);
  const isMember = user?.status === "member";

  const load = useCallback(() => {
    api.listSessions()
      .then((list) => setSessions([...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))))
      .catch(() => setSessions((s) => s ?? []));
  }, []);

  useEffect(() => { load(); }, [load, user?.user_id]);
  useEffect(() => {
    window.addEventListener(SESSIONS_CHANGED, load);
    return () => window.removeEventListener(SESSIONS_CHANGED, load);
  }, [load]);

  async function remove(session) {
    const ok = await confirm({
      title: tr("Xoá phiên này?", "Delete this session?"),
      message: tr(
        `"${session.name}" cùng tài liệu và lịch sử hỏi đáp sẽ bị xoá vĩnh viễn.`,
        `"${session.name}" and its documents and chat history will be permanently deleted.`,
      ),
      confirmText: tr("Xoá", "Delete"),
      cancelText: tr("Huỷ", "Cancel"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteSession(session.id);
      if (pathname === `/sessions/${session.id}`) navigate("/");
      notifySessionsChanged();
      toast.success(tr("Đã xoá phiên.", "Session deleted."));
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <>
      {/* phone: dim the page behind the drawer */}
      <div
        className={`fixed inset-0 z-40 bg-ink/20 backdrop-blur-[1px] transition-opacity duration-300 lg:hidden ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col gap-5 border-r border-line bg-sand px-3.5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]
          transition-[transform,visibility] duration-300 ease-soft lg:visible lg:static lg:z-auto lg:w-[248px] lg:translate-x-0 lg:shadow-none 2xl:w-[272px] min-[1920px]:w-[296px]
          ${open ? "visible translate-x-0 shadow-lift" : "invisible -translate-x-full"}`}
        aria-label={tr("Điều hướng", "Navigation")}
      >
        <div className="flex items-center justify-between px-1.5">
          <Link to="/" className="rounded-xl"><Logo size={26} withName /></Link>
          <button type="button" onClick={onClose} className="btn-icon lg:hidden" aria-label={tr("Đóng menu", "Close menu")}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <button type="button" onClick={() => navigate("/")} className="btn h-11 justify-start border border-line bg-white px-3.5 text-ink shadow-soft hover:border-line-strong">
          <Icon name="plus" size={17} />
          {tr("Phân tích mới", "New analysis")}
        </button>

        <nav className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 scroll-soft" aria-label={tr("Phiên gần đây", "Recent sessions")}>
          <div className="px-2.5 pb-2 text-xs font-medium text-muted">{tr("Gần đây", "Recent")}</div>
          {sessions === null && (
            <div className="space-y-2 px-2.5" aria-hidden="true">
              {[0, 1, 2].map((i) => <div key={i} className="h-9 rounded-xl bg-beige/70 animate-pulse" />)}
            </div>
          )}
          {sessions?.length === 0 && (
            <p className="px-2.5 text-[13px] leading-relaxed text-muted">
              {tr("Chưa có phiên nào. Bắt đầu bằng việc tải một báo cáo lên.", "No sessions yet. Start by uploading a report.")}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {sessions?.map((s) => (
              <li key={s.id} className="group relative">
                <NavLink
                  to={`/sessions/${s.id}`}
                  className={({ isActive }) =>
                    `flex flex-col rounded-xl px-2.5 py-2 pr-9 transition-colors duration-200 ease-soft ${isActive ? "bg-beige-deep" : "hover:bg-beige"}`}
                >
                  <span className="truncate text-sm font-medium text-ink">{s.name}</span>
                  <span className="text-xs text-muted">
                    {tr(`${s.document_count} tài liệu`, `${s.document_count} document${s.document_count === 1 ? "" : "s"}`)} · {relativeDay(s.created_at, lang)}
                  </span>
                </NavLink>
                <button
                  type="button"
                  onClick={() => remove(s)}
                  aria-label={tr(`Xoá phiên ${s.name}`, `Delete session ${s.name}`)}
                  className="btn-icon absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <Icon name="trash" size={15} />
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2.5 border-t border-line px-1 pt-3.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-beige-deep text-[13px] font-semibold text-ink-soft">
            {person.initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-ink">{person.name}</div>
            {isMember
              ? <div className="truncate text-xs text-muted">{person.sub}</div>
              : <Link to="/login" className="block truncate text-xs font-medium text-sage underline-offset-2 hover:underline">{tr("Đăng nhập để lưu", "Sign in to save")}</Link>}
          </div>
          <NavLink
            to="/settings"
            aria-label={tr("Cài đặt", "Settings")}
            className={({ isActive }) => `btn-icon ${isActive ? "bg-beige-deep text-ink" : ""}`}
          >
            <Icon name="settings" size={18} />
          </NavLink>
        </div>
      </aside>
    </>
  );
}
