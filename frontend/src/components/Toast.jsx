import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";

const ToastContext = createContext(null);
const STYLE = {
  success: { icon: "check", tone: "bg-sage-soft text-sage-dark" },
  error: { icon: "alert", tone: "bg-clay-soft text-clay-ink" },
  info: { icon: "info", tone: "bg-beige text-ink-soft" },
};

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((list) => list.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((message, kind = "info", ms = 4200) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((list) => [...list.slice(-2), { id, message, kind }]);
    timers.current.set(id, setTimeout(() => dismiss(id), ms));
  }, [dismiss]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const value = useMemo(() => ({
    success: (m) => push(m, "success"),
    error: (m) => push(m, "error", 6500),
    info: (m) => push(m, "info"),
  }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="fixed bottom-5 right-5 z-[100] flex w-[min(92vw,360px)] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            role={item.kind === "error" ? "alert" : "status"}
            className="flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-lift animate-fade-up"
          >
            <span className={`mt-0.5 grid h-6 w-6 place-items-center rounded-full ${STYLE[item.kind].tone}`}>
              <Icon name={STYLE[item.kind].icon} size={14} strokeWidth={2.2} />
            </span>
            <p className="flex-1 text-sm leading-snug text-ink">{item.message}</p>
            <button type="button" onClick={() => dismiss(item.id)} aria-label="Đóng thông báo" className="btn-icon -mr-1.5 -mt-1 h-7 w-7">
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
