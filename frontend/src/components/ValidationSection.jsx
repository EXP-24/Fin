import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useLanguage } from "../i18n.jsx";

/**
 * Arithmetic-check details of one document: accounting identities (e.g. total
 * assets = total capital) recomputed from the extracted numbers. A mismatch usually
 * means a number was misread; it is not a judgement of the company's finances.
 */
export default function ValidationSection({ sessionId, doc }) {
  const { tr, lang } = useLanguage();
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setReport(null);
    setError("");
    api.getValidation(sessionId, doc.id)
      .then((r) => alive && setReport(r))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [sessionId, doc.id]);

  const fmt = (n) => Number(n).toLocaleString(lang === "EN" ? "en-US" : "vi-VN");

  if (error) return <p role="alert" className="text-xs text-clay-ink">{error}</p>;
  if (!report) return <div className="h-14 rounded-xl bg-beige/60 animate-pulse" aria-hidden="true" />;

  if (report.status === "no_data") {
    return (
      <p className="text-xs leading-relaxed text-muted">
        {tr(
          "Không nhận diện được bảng báo cáo theo mã số (có thể là báo cáo ngân hàng hoặc bảng không theo mẫu chuẩn). Bạn vẫn hỏi đáp bình thường được.",
          "No statement tables with line codes were recognised (it may be a bank report or a non-standard table). You can still ask questions.",
        )}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2 text-xs animate-fade-in">
      <p className="text-muted">
        {tr(`${report.checks_passed}/${report.checks_run} phép kiểm tra khớp.`, `${report.checks_passed}/${report.checks_run} checks match.`)}
      </p>
      {report.warnings.map((w, i) => (
        <div key={`${w.rule}-${w.year}-${i}`} className="rounded-xl bg-canvas p-3">
          <div className="font-medium leading-snug text-ink">{w.title}</div>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
            <dt className="text-muted">{tr("Năm", "Year")}</dt>
            <dd className="text-right text-ink">{w.year}</dd>
            <dt className="text-muted">{tr("Kỳ vọng", "Expected")}</dt>
            <dd className="text-right text-ink">{fmt(w.expected)}</dd>
            <dt className="text-muted">{tr("Đọc được", "Read")}</dt>
            <dd className="text-right text-ink">{fmt(w.actual)}</dd>
            <dt className="text-muted">{tr("Chênh lệch", "Difference")}</dt>
            <dd className="text-right font-medium text-clay-ink">{fmt(w.difference)}</dd>
            {w.pages?.length > 0 && (
              <>
                <dt className="text-muted">{tr("Trang", "Page")}</dt>
                <dd className="text-right text-ink">{w.pages.join(", ")}</dd>
              </>
            )}
          </dl>
        </div>
      ))}
      {report.skipped_rules?.length > 0 && (
        <p className="text-muted">
          {tr(`${report.skipped_rules.length} phép kiểm tra chưa chạy được vì thiếu dòng số liệu.`, `${report.skipped_rules.length} checks could not run (a line was not extracted).`)}
        </p>
      )}
      {report.warnings.length > 0 && (
        <p className="leading-relaxed text-muted">
          {tr("Chênh lệch thường do số bị đọc sai, không phải đánh giá về tình hình tài chính của công ty.", "A mismatch usually means a number was misread; it is not a judgement of the company's finances.")}
        </p>
      )}
    </div>
  );
}
