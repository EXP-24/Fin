import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { useLanguage } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// Closed with ✕ once per browser tab: a reload keeps it closed, a new visit shows it again.
const SEEN_KEY = "guestPromptClosed";
const wasClosed = () => { try { return sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return false; } };
const markClosed = () => { try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* storage unavailable */ } };

/**
 * Asks guests to sign up or sign in so their work is kept. Deliberately sticky:
 * only the ✕ button closes it; clicks on the backdrop and Esc do nothing.
 */
export default function GuestPromptModal() {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const [open, setOpen] = useState(() => !wasClosed());
  const boxRef = useRef(null);
  const primaryRef = useRef(null);
  const show = open && user?.status !== "member";

  useEffect(() => {
    if (!show) return undefined;
    const previous = document.activeElement;
    primaryRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        // swallow it so drawers underneath don't react either
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (e.key !== "Tab" || !boxRef.current) return;
      // keep keyboard focus inside the dialog
      const items = boxRef.current.querySelectorAll("a[href], button:not([disabled])");
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!boxRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [show]);

  if (!show) return null;

  function close() {
    markClosed();
    setOpen(false);
  }

  const perks = [
    tr("Giữ lại các phiên phân tích và tài liệu đã tải lên", "Keep your analysis sessions and uploaded documents"),
    tr("Xem lại lịch sử trò chuyện bất cứ lúc nào", "Come back to your chat history any time"),
    tr("Dùng trên nhiều thiết bị với cùng một tài khoản", "Use the same account on any device"),
  ];

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4">
      {/* backdrop: intentionally not clickable-to-close */}
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px] animate-fade-in" aria-hidden="true" />
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-prompt-title"
        aria-describedby="guest-prompt-desc"
        className="relative w-full max-w-[400px] rounded-3xl border border-line bg-white p-6 shadow-lift animate-fade-up sm:p-7"
      >
        <button
          type="button"
          onClick={close}
          className="btn-icon absolute right-3 top-3"
          aria-label={tr("Đóng", "Close")}
        >
          <Icon name="close" size={18} />
        </button>

        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-beige text-sage-dark">
          <Icon name="book" size={20} />
        </div>
        <h2 id="guest-prompt-title" className="mt-4 pr-8 text-[19px] font-semibold tracking-[-0.01em] text-ink">
          {tr("Lưu lại công việc của bạn", "Keep your work")}
        </h2>
        <p id="guest-prompt-desc" className="mt-2 text-sm leading-relaxed text-muted">
          {tr(
            "Bạn đang dùng chế độ khách, lịch sử trò chuyện sẽ không được lưu. Đăng ký hoặc đăng nhập để giữ lại dữ liệu.",
            "You're using Finsight as a guest, so your chat history won't be saved. Sign up or sign in to keep your data.",
          )}
        </p>

        <ul className="mt-4 space-y-2">
          {perks.map((text) => (
            <li key={text} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-ink-soft">
              <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-sage-soft text-sage-dark">
                <Icon name="check" size={11} />
              </span>
              {text}
            </li>
          ))}
        </ul>

        <div className="mt-6 grid gap-2">
          <Link ref={primaryRef} to="/login" state={{ mode: "signup" }} className="btn-primary w-full">
            {tr("Tạo tài khoản miễn phí", "Create a free account")}
          </Link>
          <Link to="/login" className="btn-ghost h-11 w-full">
            {tr("Tôi đã có tài khoản, đăng nhập", "I have an account, sign in")}
          </Link>
        </div>
      </div>
    </div>
  );
}
