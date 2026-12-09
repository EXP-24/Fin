import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api, notifySessionsChanged } from "../api.js";
import { useAuth } from "../auth.jsx";
import ChatPanel from "../components/ChatPanel.jsx";
import DocumentPanel, { ACCEPT, uploadAll } from "../components/DocumentPanel.jsx";
import Icon from "../components/Icon.jsx";
import { useToast } from "../components/Toast.jsx";
import { useLanguage } from "../i18n.jsx";

const DOCS_KEY = "docsPanel";
const GUEST_NOTE_KEY = "guestNoticeDismissed";
const readFlag = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v === null ? fallback : v === "1"; } catch { return fallback; }
};
const writeFlag = (key, on) => { try { localStorage.setItem(key, on ? "1" : "0"); } catch { /* storage unavailable */ } };
// The docs panel is a column on wide screens and an overlay sheet on small ones:
// only the column's open/closed choice is remembered, the sheet always starts closed.
const isWide = () => window.matchMedia("(min-width: 1024px)").matches;

export default function SessionPage() {
  const { sessionId } = useParams();
  const { tr } = useLanguage();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [docsOpen, setDocsOpen] = useState(() => isWide() && readFlag(DOCS_KEY, true));
  const [guestNoteHidden, setGuestNoteHidden] = useState(() => readFlag(GUEST_NOTE_KEY, false));
  const fileRef = useRef(null);
  const initialPrompt = location.state?.initialPrompt || "";

  const refresh = useCallback(async () => {
    const [detail, docs] = await Promise.all([api.getSession(sessionId), api.listDocuments(sessionId)]);
    setSession(detail);
    setDocuments(docs);
  }, [sessionId]);

  useEffect(() => {
    setSession(null);
    setError("");
    refresh().catch((e) => setError(e.message));
  }, [refresh]);

  function toggleDocs(open = !docsOpen) {
    setDocsOpen(open);
    if (isWide()) writeFlag(DOCS_KEY, open);
  }

  // Esc closes the sheet on small screens
  useEffect(() => {
    if (!docsOpen) return;
    const onKey = (e) => { if (e.key === "Escape" && !isWide()) setDocsOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [docsOpen]);

  async function upload(files) {
    if (!files.length || uploading) return;
    setUploading(true);
    toggleDocs(true);
    try {
      await uploadAll(sessionId, files);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
      await refresh().catch(() => {});
      notifySessionsChanged();
    }
  }

  if (error) {
    return (
      <div className="grid h-full place-items-center p-6">
        <div className="max-w-sm text-center">
          <p className="text-[15px] font-medium text-ink">{tr("Không mở được phiên này", "Can't open this session")}</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <Link to="/" className="btn-ghost mt-5">{tr("Về trang chủ", "Go home")}</Link>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto flex max-w-[760px] flex-col gap-4 p-8" aria-hidden="true">
        <div className="h-6 w-1/3 rounded-lg bg-beige animate-pulse" />
        <div className="h-24 rounded-2xl bg-beige/60 animate-pulse" />
      </div>
    );
  }

  const isGuest = user?.status !== "member";

  return (
    <div className="flex h-full">
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-line px-5 md:px-6">
          <h1 className="truncate text-[15px] font-semibold text-ink">{session.name}</h1>
          <button
            type="button"
            onClick={() => toggleDocs()}
            aria-expanded={docsOpen}
            className={`btn h-9 shrink-0 rounded-xl border px-3 text-[13px] ${docsOpen ? "border-line bg-beige text-ink" : "border-line bg-white text-ink hover:border-line-strong"}`}
          >
            <Icon name="files" size={16} />
            {tr("Tài liệu", "Documents")}
            <span className="rounded-md bg-white/70 px-1.5 text-xs tabular-nums text-muted">{documents.length}</span>
          </button>
        </header>

        {isGuest && !guestNoteHidden && (
          <div className="flex shrink-0 items-center justify-center gap-3 bg-honey-soft px-5 py-2 text-[13px] text-honey-ink animate-fade-in">
            <span>{tr("Bạn đang dùng chế độ khách, lịch sử trò chuyện sẽ không được lưu.", "You're a guest: chat history won't be saved.")}</span>
            <Link to="/login" state={{ mode: "signup" }} className="font-semibold underline underline-offset-2">{tr("Tạo tài khoản", "Create account")}</Link>
            <button
              type="button"
              onClick={() => { setGuestNoteHidden(true); writeFlag(GUEST_NOTE_KEY, true); }}
              aria-label={tr("Ẩn thông báo", "Dismiss")}
              className="grid h-6 w-6 place-items-center rounded-lg hover:bg-white/60"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        )}

        <ChatPanel
          key={sessionId}
          sessionId={sessionId}
          documents={documents}
          initialPrompt={initialPrompt}
          onInitialPromptUsed={() => navigate(location.pathname, { replace: true, state: null })}
          onUploadClick={() => fileRef.current?.click()}
        />
      </section>

      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => upload(Array.from(e.target.files || []))}
      />

      {/* documents: a column on wide screens, a sheet from the right on small ones */}
      <div
        className={`fixed inset-0 z-30 bg-ink/15 transition-opacity duration-300 lg:hidden ${docsOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={() => toggleDocs(false)}
        aria-hidden="true"
      />
      <aside
        aria-label={tr("Tài liệu", "Documents")}
        className={`fixed inset-y-0 right-0 z-40 w-[min(92vw,340px)] border-l border-line bg-white transition-[transform,visibility] duration-300 ease-soft
          lg:static lg:z-auto lg:w-[340px] lg:transition-none
          ${docsOpen ? "visible translate-x-0 shadow-lift lg:shadow-none" : "invisible translate-x-full lg:hidden"}`}
      >
        <DocumentPanel
          sessionId={sessionId}
          documents={documents}
          onChange={refresh}
          onUpload={upload}
          uploading={uploading}
          onPickFiles={() => fileRef.current?.click()}
          onClose={() => toggleDocs(false)}
        />
      </aside>
    </div>
  );
}
