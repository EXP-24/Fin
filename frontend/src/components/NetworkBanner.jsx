import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { useLanguage } from "../i18n.jsx";

/** Quiet banner shown while the browser reports it is offline. */
export default function NetworkBanner() {
  const { tr } = useLanguage();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (online) return null;
  return (
    <div role="alert" className="fixed left-1/2 top-3 z-[110] -translate-x-1/2 flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm text-ink-soft shadow-lift animate-fade-up">
      <Icon name="wifiOff" size={16} className="text-honey-ink" />
      {tr("Mất kết nối mạng. Thao tác sẽ được gửi khi có mạng trở lại.", "You're offline. Actions resume when you're back online.")}
    </div>
  );
}
