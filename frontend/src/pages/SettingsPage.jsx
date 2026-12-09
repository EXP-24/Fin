import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, notifySessionsChanged } from "../api.js";
import { describeUser, useAuth } from "../auth.jsx";
import { useConfirm } from "../components/ConfirmDialog.jsx";
import { useToast } from "../components/Toast.jsx";
import { useLanguage } from "../i18n.jsx";

function Card({ title, children }) {
  return (
    <section className="card flex flex-col gap-4 p-5 md:p-6">
      <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
      <span className="text-muted">{label}</span>
      <span className="font-medium text-ink">{children}</span>
    </div>
  );
}

export default function SettingsPage() {
  const { tr, lang, setLang } = useLanguage();
  const { user, logout } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const isMember = user?.status === "member";
  const person = describeUser(user, tr);
  const methods = [
    user?.google && "Google",
    user?.has_password && tr("Email và mật khẩu", "Email and password"),
  ].filter(Boolean).join(" · ");

  async function deleteAll() {
    const ok = await confirm({
      title: tr("Xoá toàn bộ dữ liệu?", "Delete all data?"),
      message: tr("Mọi phiên, tài liệu và lịch sử hỏi đáp của bạn sẽ bị xoá vĩnh viễn. Không thể hoàn tác.", "All your sessions, documents and chat history will be permanently deleted. This can't be undone."),
      confirmText: tr("Xoá tất cả", "Delete everything"),
      cancelText: tr("Huỷ", "Cancel"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const sessions = await api.listSessions();
      for (const s of sessions) await api.deleteSession(s.id);
      notifySessionsChanged();
      toast.success(tr("Đã xoá toàn bộ dữ liệu.", "All data deleted."));
      navigate("/");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await logout();
    notifySessionsChanged();
    navigate("/login");
  }

  return (
    <div className="h-full overflow-y-auto scroll-soft">
      <div className="mx-auto flex max-w-[640px] flex-col gap-5 px-5 py-10 animate-fade-up">
        <h1 className="text-2xl font-semibold tracking-[-0.01em] text-ink">{tr("Cài đặt", "Settings")}</h1>

        <Card title={tr("Tài khoản", "Account")}>
          {isMember ? (
            <>
              <Row label={tr("Tên hiển thị", "Name")}>{person.name}</Row>
              <Row label="Email">{person.sub}</Row>
              <Row label={tr("Đăng nhập bằng", "Signs in with")}>{methods || "—"}</Row>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-sm text-sm text-muted">
                {tr("Bạn đang dùng chế độ khách. Tạo tài khoản để lưu lịch sử hỏi đáp; các phiên hiện có sẽ được giữ lại.", "You're a guest. Create an account to keep your chats; current sessions are kept.")}
              </p>
              <Link to="/login" state={{ mode: "signup" }} className="btn-primary h-10">{tr("Tạo tài khoản", "Create account")}</Link>
            </div>
          )}
        </Card>

        <Card title={tr("Ngôn ngữ giao diện", "Interface language")}>
          <div role="group" aria-label={tr("Ngôn ngữ", "Language")} className="grid max-w-[280px] grid-cols-2 gap-1 rounded-2xl bg-beige p-1">
            {[["VN", "Tiếng Việt"], ["EN", "English"]].map(([code, label]) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className={`h-9 rounded-xl text-sm font-medium transition-[background-color,box-shadow,color] duration-200 ease-soft ${lang === code ? "bg-white text-ink shadow-soft" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[13px] text-muted">{tr("AI luôn trả lời theo ngôn ngữ bạn dùng để hỏi.", "The AI always answers in the language you ask in.")}</p>
        </Card>

        <Card title={tr("Dữ liệu và quyền riêng tư", "Data and privacy")}>
          <p className="text-[13px] leading-relaxed text-muted">
            {tr(
              "Tài liệu được lưu trên máy chủ Finsight. Khi bạn đặt câu hỏi, các đoạn liên quan được gửi tới nhà cung cấp AI (Groq) để tạo câu trả lời.",
              "Documents are stored on the Finsight server. When you ask, the relevant passages are sent to the AI provider (Groq) to write the answer.",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={deleteAll} className="btn h-10 border border-clay-soft bg-white px-4 text-clay-ink hover:bg-clay-soft">
              {busy ? tr("Đang xoá…", "Deleting…") : tr("Xoá toàn bộ phiên và tài liệu", "Delete all sessions and documents")}
            </button>
            {isMember && (
              <button type="button" onClick={signOut} className="btn-ghost">{tr("Đăng xuất", "Sign out")}</button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
