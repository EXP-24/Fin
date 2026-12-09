import { Link } from "react-router-dom";
import { useLanguage } from "../i18n.jsx";

export default function NotFoundPage() {
  const { tr } = useLanguage();
  return (
    <div className="grid h-full place-items-center p-6">
      <div className="text-center animate-fade-up">
        <p className="text-5xl font-semibold tracking-tight text-line-strong">404</p>
        <p className="mt-3 text-[15px] font-medium text-ink">{tr("Không tìm thấy trang này", "Page not found")}</p>
        <Link to="/" className="btn-ghost mt-6">{tr("Về trang chủ", "Go home")}</Link>
      </div>
    </div>
  );
}
