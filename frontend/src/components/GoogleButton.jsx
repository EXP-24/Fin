import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../i18n.jsx";

const GIS_SRC = "https://accounts.google.com/gsi/client";
let gisPromise = null;

function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GIS_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => { gisPromise = null; reject(new Error("Không tải được Google Sign-In.")); };
      document.head.appendChild(script);
    });
  }
  return gisPromise;
}

/**
 * "Continue with Google" via Google Identity Services. Google renders its own
 * button (its branding rules); we receive an ID token and hand it to onCredential.
 * Without a client id the button is shown disabled with a short explanation.
 */
export default function GoogleButton({ clientId, onCredential, text = "continue_with", disabled }) {
  const { lang, tr } = useLanguage();
  const slot = useRef(null);
  const callback = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  callback.current = onCredential;

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !slot.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => callback.current?.(response.credential),
          ux_mode: "popup",
          context: text === "signup_with" ? "signup" : "signin",
        });
        slot.current.innerHTML = "";
        window.google.accounts.id.renderButton(slot.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text,
          logo_alignment: "center",
          width: Math.min(400, Math.max(200, slot.current.offsetWidth || 360)),
          locale: lang === "EN" ? "en" : "vi",
        });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => { cancelled = true; };
  }, [clientId, lang, text]);

  if (!clientId || failed) {
    return (
      <div className="flex flex-col gap-1.5">
        <button type="button" disabled className="btn h-11 w-full rounded-full border border-line bg-white text-[15px] text-ink opacity-60">
          <GoogleMark />
          {tr("Tiếp tục với Google", "Continue with Google")}
        </button>
        <p className="text-center text-xs text-muted">
          {failed
            ? tr("Không tải được Google. Hãy kiểm tra kết nối mạng.", "Couldn't load Google. Check your connection.")
            : tr("Đăng nhập Google chưa được bật trên máy chủ này.", "Google sign-in isn't enabled on this server.")}
        </p>
      </div>
    );
  }

  return (
    <div className={`flex min-h-[44px] w-full justify-center ${disabled ? "pointer-events-none opacity-60" : ""}`}>
      <div ref={slot} className="w-full [&>div]:mx-auto" />
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
