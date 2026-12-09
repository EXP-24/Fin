import { useEffect, useState } from "react";
import { api, notifySessionsChanged } from "../api.js";
import { useLanguage } from "../i18n.jsx";
import { useConfirm } from "./ConfirmDialog.jsx";
import Icon from "./Icon.jsx";
import { useToast } from "./Toast.jsx";
import ValidationSection from "./ValidationSection.jsx";

export const ACCEPT = ".pdf,.docx,.md,.markdown,.json";

/** Upload several files into a session, one after another (throws on the first failure). */
export async function uploadAll(sessionId, files) {
  for (const file of files) {
    await api.uploadDocument(sessionId, file);
  }
}

export default function DocumentPanel({ sessionId, documents, onChange, onUpload, uploading, onPickFiles, onClose }) {
  const { tr } = useLanguage();
  const confirm = useConfirm();
  const toast = useToast();
  const [dragging, setDragging] = useState(false);
  const [openId, setOpenId] = useState(null);
  const hasProcessing = documents.some((d) => d.status === "processing");

  // poll while anything is being indexed
  useEffect(() => {
    if (!hasProcessing) return undefined;
    const timer = setInterval(() => { Promise.resolve(onChange()).catch(() => {}); }, 1500);
    return () => clearInterval(timer);
  }, [hasProcessing, onChange]);

  async function remove(doc) {
    const ok = await confirm({
      title: tr("Xoá tài liệu?", "Remove document?"),
      message: tr(`"${doc.filename}" sẽ bị xoá khỏi phiên này. Các câu trả lời cũ sẽ không mở được nguồn từ tài liệu này.`, `"${doc.filename}" will be removed from this session. Earlier answers will lose this source.`),
      confirmText: tr("Xoá", "Remove"),
      cancelText: tr("Huỷ", "Cancel"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteDocument(sessionId, doc.id);
      await onChange();
      notifySessionsChanged();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[60px] shrink-0 items-center justify-between px-5">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Tài liệu", "Documents")}</h2>
        <button type="button" onClick={onClose} className="btn-icon" aria-label={tr("Đóng khung tài liệu", "Close documents")}>
          <Icon name="close" size={17} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5 scroll-soft">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); onUpload(Array.from(e.dataTransfer.files || [])); }}
          className={`flex flex-col items-center gap-2 rounded-2xl border-[1.5px] border-dashed px-4 py-6 text-center transition-colors duration-200 ease-soft
            ${dragging ? "border-sage bg-sage-soft/60" : "border-line-strong bg-canvas"}`}
        >
          <Icon name="upload" size={22} className={dragging ? "text-sage" : "text-muted"} />
          <p className="text-[13px] text-ink-soft">{tr("Kéo thả tệp vào đây, hoặc", "Drop files here, or")}</p>
          <button type="button" disabled={uploading} onClick={onPickFiles} className="btn h-9 rounded-xl border border-line bg-white px-4 text-ink hover:border-line-strong">
            {uploading ? tr("Đang tải lên…", "Uploading…") : tr("Chọn tệp", "Choose files")}
          </button>
          <p className="text-xs text-muted">{tr("PDF có lớp chữ, Word (.docx), Markdown, JSON", "Text-based PDF, Word (.docx), Markdown, JSON")}</p>
        </div>

        {documents.length === 0 && !uploading && (
          <p className="px-1 text-[13px] text-muted">{tr("Chưa có tài liệu nào trong phiên này.", "No documents in this session yet.")}</p>
        )}

        <ul className="flex flex-col gap-2.5">
          {documents.map((doc) => (
            <DocumentCard
              key={doc.id}
              sessionId={sessionId}
              doc={doc}
              open={openId === doc.id}
              onToggle={() => setOpenId(openId === doc.id ? null : doc.id)}
              onRemove={() => remove(doc)}
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

function DocumentCard({ sessionId, doc, open, onToggle, onRemove }) {
  const { tr } = useLanguage();
  const progress = Math.max(0, Math.min(100, doc.progress ?? 0));
  const status = doc.status === "processing"
    ? tr(`Đang xử lý · ${progress}%`, `Processing · ${progress}%`)
    : doc.status === "ready"
      ? tr(`Sẵn sàng · ${doc.chunk_count} đoạn`, `Ready · ${doc.chunk_count} chunks`)
      : tr("Xử lý thất bại", "Processing failed");

  const check = doc.status !== "ready" ? null
    : doc.validation_status === "warning"
      ? { tone: "bg-honey-soft text-honey-ink", icon: "alert", text: tr(`Kiểm tra số học: ${doc.warning_count} cảnh báo`, `Arithmetic check: ${doc.warning_count} warning${doc.warning_count === 1 ? "" : "s"}`) }
      : doc.validation_status === "ok"
        ? { tone: "bg-sage-soft text-sage-dark", icon: "check", text: tr("Kiểm tra số học: khớp", "Arithmetic check: all match") }
        : doc.validation_status === "no_data"
          ? { tone: "bg-beige text-ink-soft", icon: "info", text: tr("Chưa nhận diện được bảng số liệu", "No statement tables recognised") }
          : null;

  return (
    <li className="group rounded-2xl border border-line bg-white p-3 transition-shadow duration-200 ease-soft hover:shadow-soft animate-fade-up">
      <div className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-beige text-[10px] font-semibold uppercase text-ink-soft">
          {doc.kind}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-ink" title={doc.filename}>{doc.filename}</div>
          <div className={`text-xs ${doc.status === "failed" ? "text-clay-ink" : "text-muted"}`}>{status}</div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={tr(`Xoá ${doc.filename}`, `Remove ${doc.filename}`)}
          className="btn-icon -mr-1 -mt-1 h-8 w-8 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>

      {doc.status === "processing" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-beige" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={status}>
          <div className="h-full rounded-full bg-sage transition-[width] duration-700 ease-soft" style={{ width: `${Math.max(progress, 4)}%` }} />
        </div>
      )}

      {doc.status === "failed" && doc.error && (
        <p className="mt-2 break-words text-xs leading-relaxed text-clay-ink">{doc.error}</p>
      )}

      {check && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className={`mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-[filter] duration-200 hover:brightness-[0.98] ${check.tone}`}
        >
          <Icon name={check.icon} size={14} strokeWidth={2} />
          <span className="flex-1">{check.text}</span>
          <Icon name="chevronDown" size={14} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {open && <div className="mt-2.5"><ValidationSection sessionId={sessionId} doc={doc} /></div>}
    </li>
  );
}
