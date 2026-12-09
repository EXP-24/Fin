import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, notifySessionsChanged } from "../api.js";
import { describeUser, useAuth } from "../auth.jsx";
import { ACCEPT, uploadAll } from "../components/DocumentPanel.jsx";
import Icon from "../components/Icon.jsx";
import { useToast } from "../components/Toast.jsx";
import { nameFromFile, nameFromQuestion } from "../format.js";
import { useLanguage } from "../i18n.jsx";

/** "New analysis": drop reports or ask a question; a session is created on the first action. */
export default function HomePage() {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const fileRef = useRef(null);
  const askRef = useRef(null);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const person = describeUser(user, tr);
  const greetingName = user?.status === "member" ? person.name : "";

  // grow with the text (and with a placeholder that wraps on narrow phones)
  useLayoutEffect(() => {
    const el = askRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [question]);

  async function start(files, prompt) {
    if (busy) return;
    setBusy(true);
    try {
      const name = files.length ? nameFromFile(files[0].name) : nameFromQuestion(prompt);
      const session = await api.createSession(name);
      notifySessionsChanged();
      if (files.length) {
        try {
          await uploadAll(session.id, files);
        } catch (e) {
          toast.error(e.message); // the session exists; the user can retry inside it
        }
      }
      notifySessionsChanged();
      navigate(`/sessions/${session.id}`, { state: prompt ? { initialPrompt: prompt } : null });
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (question.trim()) start([], question.trim());
    }
  }

  return (
    <div className="h-full overflow-y-auto scroll-soft">
      <div className="mx-auto flex min-h-full max-w-[680px] flex-col justify-center gap-6 px-4 py-8 sm:gap-8 sm:px-6 sm:py-12 2xl:max-w-[760px]">
        <div className="text-center animate-fade-up">
          <h1 className="text-balance text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[28px] md:text-[32px] 2xl:text-[36px]">
            {greetingName ? tr(`Chào ${greetingName},`, `Hi ${greetingName},`) : tr("Xin chào,", "Hello,")}
            <span className="block text-muted">{tr("hôm nay bạn muốn phân tích gì?", "what would you like to analyse today?")}</span>
          </h1>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); start(Array.from(e.dataTransfer.files || []), question.trim()); }}
          className={`flex flex-col items-center gap-3 rounded-3xl border-[1.5px] border-dashed px-5 py-8 text-center sm:px-6 sm:py-10 transition-colors duration-200 ease-soft animate-fade-up
            ${dragging ? "border-sage bg-sage-soft/60" : "border-line-strong bg-white/60"}`}
          style={{ animationDelay: "60ms" }}
        >
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-beige text-sage">
            <Icon name="upload" size={22} />
          </div>
          <p className="text-[15px] font-medium text-ink">{tr("Kéo thả báo cáo tài chính vào đây", "Drop financial reports here")}</p>
          <p className="max-w-sm text-[13px] text-muted">
            {tr("PDF có lớp chữ, Word (.docx), Markdown hoặc JSON. Tải nhiều báo cáo cùng lúc để so sánh giữa các năm hoặc các công ty.", "Text-based PDF, Word (.docx), Markdown or JSON. Upload several reports to compare years or companies.")}
          </p>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="btn-primary mt-1">
            {busy ? tr("Đang chuẩn bị…", "Preparing…") : tr("Chọn tệp", "Choose files")}
          </button>
          <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => start(Array.from(e.target.files || []), question.trim())} />
        </div>

        <div className="flex items-center gap-3 text-xs text-muted animate-fade-up" style={{ animationDelay: "120ms" }}>
          <span className="h-px flex-1 bg-line" />{tr("hoặc hỏi ngay", "or just ask")}<span className="h-px flex-1 bg-line" />
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); if (question.trim()) start([], question.trim()); }}
          className="flex items-end gap-2 rounded-[22px] border border-line bg-white p-2 pl-4 shadow-soft transition-[border-color,box-shadow] duration-200 ease-soft focus-within:border-sage-ring focus-within:shadow-[0_0_0_4px_rgba(185,201,190,0.28)] animate-fade-up"
          style={{ animationDelay: "160ms" }}
        >
          <label htmlFor="home-ask" className="sr-only">{tr("Câu hỏi", "Question")}</label>
          <textarea
            id="home-ask"
            ref={askRef}
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={tr("Ví dụ: ROE là gì và đọc chỉ số này thế nào?", "e.g. What is ROE and how do I read it?")}
            className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent py-2 text-base leading-6 md:text-[15px] text-ink placeholder:text-muted/70 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            aria-label={tr("Gửi câu hỏi", "Send question")}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sage text-white transition-[background-color,transform,opacity] duration-200 ease-soft hover:bg-sage-dark active:scale-95 disabled:opacity-40"
          >
            <Icon name="send" size={18} strokeWidth={2.1} />
          </button>
        </form>

        <ul className="grid gap-3 text-[13px] text-ink-soft sm:grid-cols-3 animate-fade-up" style={{ animationDelay: "220ms" }}>
          {[
            ["calc", tr("Tính ROE, ROA, biên lợi nhuận bằng công thức", "ROE, ROA and margins computed by formula")],
            ["check", tr("Tự kiểm tra số học của báo cáo", "Automatic arithmetic checks")],
            ["book", tr("Mỗi câu trả lời đều kèm nguồn trích", "Every answer cites its source")],
          ].map(([icon, text]) => (
            <li key={icon} className="flex items-start gap-2.5 rounded-2xl bg-sand px-3.5 py-3">
              <Icon name={icon} size={16} className="mt-0.5 text-sage" />
              <span className="leading-snug">{text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
