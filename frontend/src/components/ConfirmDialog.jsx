import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ConfirmContext = createContext(null);

/** `const confirm = useConfirm(); if (await confirm({ title, message, danger })) ...` */
export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const cancelRef = useRef(null);

  const confirm = useCallback((options) => new Promise((resolve) => setDialog({ ...options, resolve })), []);

  const close = useCallback((result) => {
    setDialog((current) => {
      current?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    cancelRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") close(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div className="fixed inset-0 z-[90] grid place-items-center p-4">
          <div className="absolute inset-0 bg-ink/20 backdrop-blur-[2px] animate-fade-in" onClick={() => close(false)} />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="relative w-full max-w-sm rounded-3xl border border-line bg-white p-6 shadow-lift animate-fade-up"
          >
            <h2 id="confirm-title" className="text-[17px] font-semibold text-ink">{dialog.title}</h2>
            {dialog.message && <p id="confirm-message" className="mt-2 text-sm leading-relaxed text-muted">{dialog.message}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button ref={cancelRef} type="button" onClick={() => close(false)} className="btn-ghost">
                {dialog.cancelText || "Huỷ"}
              </button>
              <button
                type="button"
                onClick={() => close(true)}
                className={dialog.danger
                  ? "btn h-10 px-4 bg-clay-ink text-white hover:bg-[#843326]"
                  : "btn h-10 px-4 bg-sage text-white hover:bg-sage-dark"}
              >
                {dialog.confirmText || "Xác nhận"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
