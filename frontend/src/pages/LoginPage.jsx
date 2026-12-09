import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, notifySessionsChanged } from "../api.js";
import { FullScreenNote, useAuth } from "../auth.jsx";
import GoogleButton from "../components/GoogleButton.jsx";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import { useLanguage } from "../i18n.jsx";

export default function LoginPage() {
  const { user, setUser, loading } = useAuth();
  const { tr, lang, setLang } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState(location.state?.mode === "signup" ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [googleClientId, setGoogleClientId] = useState(null); // null = still asking

  useEffect(() => {
    api.authConfig().then((c) => setGoogleClientId(c.google_client_id || "")).catch(() => setGoogleClientId(""));
  }, []);

  if (loading) return <FullScreenNote><p role="status" className="text-sm text-muted">{tr("Đang tải…", "Loading…")}</p></FullScreenNote>;
  if (user?.status === "member") return <Navigate to="/" replace />;

  const signup = mode === "signup";

  function switchMode(next) {
    setMode(next);
    setError("");
    setPassword("");
  }

  async function finish(identityPromise) {
    setBusy(true);
    setError("");
    try {
      setUser(await identityPromise);
      notifySessionsChanged();
      navigate("/", { replace: true });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (signup && password.length < 8) {
      setError(tr("Mật khẩu cần ít nhất 8 ký tự.", "Password needs at least 8 characters."));
      return;
    }
    finish(signup ? api.register(email.trim(), password) : api.login(email.trim(), password));
  }

  return (
    <div className="flex min-h-dvh flex-wrap bg-canvas text-ink">
      {/* brand side */}
      <section className="hidden flex-1 basis-[480px] flex-col justify-between gap-12 bg-beige px-12 py-12 lg:flex xl:px-14 2xl:px-20 2xl:py-16">
        <Logo size={28} withName />
        <div className="max-w-[440px] animate-fade-up 2xl:max-w-[560px]">
          <h1 className="text-balance text-[34px] font-semibold leading-[1.15] tracking-[-0.02em] xl:text-[38px] 2xl:text-[46px]">
            {tr("Hỏi đáp báo cáo tài chính, có trích dẫn rõ ràng.", "Ask your financial reports. Get cited answers.")}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-soft 2xl:text-lg">
            {tr(
              "Tải báo cáo lên và đặt câu hỏi bằng tiếng Việt hoặc tiếng Anh. Mỗi con số đều dẫn về đúng trang trong tài liệu.",
              "Upload reports and ask in Vietnamese or English. Every figure points back to its page in the document.",
            )}
          </p>
          <ul className="mt-8 flex flex-col gap-3.5 text-[15px] text-ink-soft 2xl:text-base">
            {[
              tr("Tính ROE, ROA, biên lợi nhuận bằng công thức, không để AI đoán số", "ROE, ROA and margins computed by formula, never guessed"),
              tr("Tự kiểm tra số học: tổng tài sản có khớp tổng nguồn vốn", "Automatic checks: do total assets equal total capital?"),
              tr("Trả lời kèm nguồn, chỉ dựa trên tài liệu của bạn", "Cited answers, based only on your documents"),
            ].map((text) => (
              <li key={text} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sage-soft text-sage-dark">
                  <Icon name="check" size={12} strokeWidth={2.4} />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[13px] text-muted">© {new Date().getFullYear()} Finsight</p>
      </section>

      {/* form side */}
      <section className="flex flex-1 basis-[480px] items-center justify-center px-5 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:py-12">
        <div className="flex w-full max-w-[380px] flex-col gap-6 animate-fade-up 2xl:max-w-[420px]">
          <div className="flex items-center justify-between lg:hidden">
            <Logo size={26} withName />
          </div>

          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.01em]">
              {signup ? tr("Tạo tài khoản", "Create your account") : tr("Chào mừng trở lại", "Welcome back")}
            </h2>
            <p className="mt-1.5 text-[15px] text-muted">
              {signup ? tr("Lưu lịch sử hỏi đáp và tài liệu của bạn.", "Keep your chats and documents.") : tr("Đăng nhập để tiếp tục phân tích.", "Sign in to continue.")}
            </p>
          </div>

          <div role="group" aria-label="Đăng nhập hoặc đăng ký" className="grid grid-cols-2 gap-1 rounded-2xl bg-beige p-1">
            {[["signin", tr("Đăng nhập", "Sign in")], ["signup", tr("Đăng ký", "Sign up")]].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => switchMode(key)}
                className={`h-9 rounded-xl text-sm font-medium transition-[background-color,box-shadow,color] duration-200 ease-soft
                  ${mode === key ? "bg-white text-ink shadow-soft" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {googleClientId === null
            ? <div className="h-11 rounded-full bg-beige/60 animate-pulse" aria-hidden="true" />
            : <GoogleButton
                clientId={googleClientId}
                text={signup ? "signup_with" : "continue_with"}
                disabled={busy}
                onCredential={(credential) => finish(api.loginGoogle(credential))}
              />}

          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />{tr("hoặc dùng email", "or use email")}<span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-[13px] font-medium text-ink-soft">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@congty.vn"
                className="field"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-[13px] font-medium text-ink-soft">{tr("Mật khẩu", "Password")}</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  required
                  minLength={signup ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={signup ? tr("Tối thiểu 8 ký tự", "At least 8 characters") : ""}
                  className="field pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? tr("Ẩn mật khẩu", "Hide password") : tr("Hiện mật khẩu", "Show password")}
                  className="btn-icon absolute right-1 top-1/2 h-9 w-9 -translate-y-1/2"
                >
                  <Icon name={showPassword ? "eyeOff" : "eye"} size={17} />
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl bg-clay-soft px-3 py-2.5 text-[13px] text-clay-ink animate-fade-in">
                <Icon name="alert" size={15} className="mt-px" />{error}
              </p>
            )}

            <button type="submit" disabled={busy || !email.trim() || !password} className="btn-primary h-12 rounded-2xl text-[15px]">
              {busy ? tr("Đang xử lý…", "Working…") : signup ? tr("Tạo tài khoản", "Create account") : tr("Đăng nhập", "Sign in")}
            </button>
          </form>

          <div className="flex flex-col items-center gap-3">
            <Link to="/" className="text-sm text-ink-soft underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink">
              {tr("Dùng thử không cần tài khoản", "Try it without an account")}
            </Link>
            <div className="flex gap-1 text-xs text-muted">
              {[["VN", "Tiếng Việt"], ["EN", "English"]].map(([code, label]) => (
                <button key={code} type="button" onClick={() => setLang(code)} className={`rounded-lg px-2 py-1 transition-colors ${lang === code ? "bg-beige text-ink" : "hover:text-ink"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
