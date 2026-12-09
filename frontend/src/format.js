// Small display helpers shared by pages.

/** "hôm nay" / "hôm qua" / "3 ngày trước" / a short date. */
export function relativeDay(iso, lang = "VN") {
  if (!iso) return "";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(then)) / 86400000);
  const en = lang === "EN";
  if (days <= 0) return en ? "today" : "hôm nay";
  if (days === 1) return en ? "yesterday" : "hôm qua";
  if (days < 7) return en ? `${days} days ago` : `${days} ngày trước`;
  return then.toLocaleDateString(en ? "en-GB" : "vi-VN", { day: "numeric", month: "short" });
}

/** A session name from an uploaded file ("BCTC_ABC_2025.pdf" -> "BCTC ABC 2025"). */
export function nameFromFile(filename) {
  const base = String(filename || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  return (base || "Phân tích mới").slice(0, 80);
}

/** A session name from the first question. */
export function nameFromQuestion(question) {
  const text = String(question || "").replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 57)}…` : text || "Phân tích mới";
}
