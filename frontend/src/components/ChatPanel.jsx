import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useLanguage } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import Markdown from "./Markdown.jsx";

// Provenance label per answer branch (ChatResponse.mode).
const MODES = {
  calculator: {
    icon: "calc", tone: "bg-sage-soft text-sage-dark",
    label: ["Tính toán chính xác", "Exact calculation"],
    hint: ["Số được tính bằng công thức từ bảng báo cáo, không do AI ước đoán.", "Computed by formula from the statement tables, not estimated by the AI."],
  },
  rag: {
    icon: "book", tone: "bg-beige text-ink-soft",
    label: ["Từ tài liệu của bạn", "From your documents"],
    hint: ["Trả lời dựa trên các đoạn trích dẫn bên dưới.", "Based on the cited passages below."],
  },
  chat: {
    icon: "bulb", tone: "bg-mist-soft text-mist-ink",
    label: ["Kiến thức chung", "General knowledge"],
    hint: ["Không dựa trên tài liệu đã tải lên.", "Not based on your uploaded documents."],
  },
  out_of_scope: {
    icon: "ban", tone: "bg-beige text-muted",
    label: ["Ngoài phạm vi", "Out of scope"],
    hint: ["Finsight chỉ hỗ trợ câu hỏi về tài chính.", "Finsight only answers finance questions."],
  },
  clarify: {
    icon: "info", tone: "bg-honey-soft text-honey-ink",
    label: ["Cần làm rõ", "Needs clarification"],
    hint: ["Phiên có báo cáo của nhiều công ty: hãy ghi rõ tên công ty.", "Reports of several companies here: name the company."],
  },
  not_found: {
    icon: "search", tone: "bg-honey-soft text-honey-ink",
    label: ["Không tìm thấy trong tài liệu", "Not found in your documents"],
    hint: ["Thử hỏi cụ thể hơn, hoặc tải thêm tài liệu.", "Try a more specific question, or upload more documents."],
  },
};

function modeOf(message) {
  if (message.mode && MODES[message.mode]) return message.mode;
  return message.citations?.length ? "rag" : null; // history saved before modes existed
}

function suggestionsFor(docCount, tr) {
  const base = [
    tr("Tóm tắt kết quả kinh doanh năm gần nhất", "Summarise the latest year's results"),
    tr("Doanh thu tăng bao nhiêu so với năm trước?", "How much did revenue grow year on year?"),
    tr("ROE và ROA là bao nhiêu?", "What are ROE and ROA?"),
    tr("Khả năng thanh toán hiện hành?", "What is the current ratio?"),
  ];
  if (docCount >= 2) base.splice(1, 0, tr("So sánh lợi nhuận sau thuế giữa các công ty", "Compare net profit across the companies"));
  return base.slice(0, 4);
}

export default function ChatPanel({ sessionId, documents, initialPrompt, onInitialPromptUsed, onUploadClick }) {
  const { tr } = useLanguage();
  const [messages, setMessages] = useState([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null); // {question, message}
  const scrollRef = useRef(null);
  const busyRef = useRef(false);
  const autoSentRef = useRef(false);

  const readyDocs = documents.filter((d) => d.status === "ready").length;
  const processing = documents.some((d) => d.status === "processing");
  const canSend = !sending && !processing;

  useEffect(() => {
    let alive = true;
    setMessages([]);
    setHistoryLoaded(false);
    api.getHistory(sessionId)
      .then((history) => alive && setMessages(history))
      .catch(() => { /* guests have no stored history; the session still works */ })
      .finally(() => alive && setHistoryLoaded(true));
    return () => { alive = false; };
  }, [sessionId]);

  // A question typed on the home page is sent once its documents are indexed.
  useEffect(() => {
    const prompt = initialPrompt?.trim();
    if (!prompt || autoSentRef.current || !historyLoaded) return;
    if (processing) { setDraft(prompt); return; }
    autoSentRef.current = true;
    onInitialPromptUsed?.();
    ask(prompt);
  }, [initialPrompt, historyLoaded, processing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, sending, failure]);

  async function ask(question) {
    const q = question.trim();
    if (!q || busyRef.current) return;
    busyRef.current = true;
    setFailure(null);
    setDraft("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setSending(true);
    try {
      const res = await api.ask(sessionId, q);
      setMessages((prev) => [...prev, { role: "assistant", content: res.answer, citations: res.citations, mode: res.mode }]);
    } catch (err) {
      setMessages((prev) => prev.slice(0, -1));
      setDraft(q);
      const message = err.status === 502
        ? tr("AI đang tạm bận hoặc gặp sự cố. Vui lòng thử lại sau ít phút.", "The AI is busy or unavailable. Please try again in a moment.")
        : err.message;
      setFailure({ question: q, message, detail: err.status === 502 ? err.message : "" });
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  }

  const empty = historyLoaded && messages.length === 0 && !sending;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto scroll-soft">
        <div className="mx-auto flex max-w-[760px] flex-col gap-7 px-4 py-6 sm:px-6 sm:py-8 md:px-8 2xl:max-w-[840px] min-[1920px]:max-w-[920px]">
          {empty && (
            <EmptyState
              hasDocs={documents.length > 0}
              processing={processing}
              suggestions={suggestionsFor(readyDocs, tr)}
              onPick={setDraft}
              onUploadClick={onUploadClick}
            />
          )}

          {messages.map((m, i) =>
            m.role === "user"
              ? <UserMessage key={i} text={m.content} />
              : <AssistantMessage key={i} message={m} />,
          )}

          {sending && <Thinking hasDocs={readyDocs > 0} />}

          {failure && (
            <div role="alert" className="flex items-start gap-3 rounded-2xl bg-clay-soft px-4 py-3.5 animate-fade-up">
              <Icon name="alert" size={18} className="mt-0.5 text-clay-ink" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-clay-ink">{tr("Chưa gửi được câu hỏi", "Couldn't send your question")}</p>
                <p className="mt-0.5 text-ink-soft">{failure.message}</p>
                {failure.detail && <p className="mt-1 break-words text-xs text-muted">{failure.detail}</p>}
              </div>
              <button type="button" onClick={() => ask(failure.question)} disabled={!canSend} className="btn h-8 shrink-0 rounded-lg bg-white px-3 text-clay-ink shadow-inset hover:bg-canvas">
                {tr("Thử lại", "Retry")}
              </button>
            </div>
          )}
        </div>
      </div>

      <Composer
        value={draft}
        onChange={setDraft}
        onSubmit={() => canSend && ask(draft)}
        disabled={!canSend}
        sending={sending}
        hint={processing
          ? tr("Tài liệu đang được xử lý. Bạn có thể soạn trước câu hỏi.", "Documents are processing. You can draft your question meanwhile.")
          : readyDocs >= 2
            ? tr("Phiên có nhiều tài liệu: hãy nêu rõ tên công ty hoặc năm trong câu hỏi.", "Several documents here: name the company or year in your question.")
            : tr("Câu trả lời do AI tạo dựa trên tài liệu của bạn, không phải tư vấn đầu tư.", "Answers are AI-generated from your documents, not investment advice.")}
      />
    </div>
  );
}

function EmptyState({ hasDocs, processing, suggestions, onPick, onUploadClick }) {
  const { tr } = useLanguage();
  return (
    <div className="flex flex-col items-center gap-3 pt-10 text-center animate-fade-up md:pt-20">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-beige text-sage">
        <Icon name={hasDocs ? "book" : "upload"} size={22} />
      </div>
      <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.01em] text-ink">
        {!hasDocs
          ? tr("Bắt đầu với một báo cáo tài chính", "Start with a financial report")
          : processing
            ? tr("Đang đọc tài liệu của bạn…", "Reading your documents…")
            : tr("Tài liệu đã sẵn sàng", "Your documents are ready")}
      </h2>
      <p className="max-w-md text-[15px] text-muted">
        {!hasDocs
          ? tr("Tải lên PDF có lớp chữ, Word (.docx), Markdown hoặc JSON. Bạn cũng có thể hỏi kiến thức tài chính chung.", "Upload a text-based PDF, Word (.docx), Markdown or JSON. You can also ask general finance questions.")
          : tr("Hỏi về số liệu, chỉ số hay so sánh giữa các năm. Mỗi câu trả lời đều kèm nguồn.", "Ask about figures, ratios or year-on-year changes. Every answer cites its source.")}
      </p>
      {!hasDocs && (
        <button type="button" onClick={onUploadClick} className="btn-primary mt-3">
          <Icon name="upload" size={17} />
          {tr("Tải tài liệu lên", "Upload documents")}
        </button>
      )}
      <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className="rounded-full border border-line bg-white px-3.5 py-2 text-[13px] text-ink-soft transition-colors duration-200 ease-soft hover:border-line-strong hover:bg-canvas"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function UserMessage({ text }) {
  return (
    <div className="flex justify-end animate-fade-up">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-[20px] rounded-br-md bg-beige px-4 py-2.5 text-[15px] leading-relaxed text-ink min-[1920px]:text-base">
        {text}
      </div>
    </div>
  );
}

function Thinking({ hasDocs }) {
  const { tr } = useLanguage();
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted animate-fade-in">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-sage animate-breathe" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      {hasDocs ? tr("Đang đọc tài liệu…", "Reading your documents…") : tr("Đang suy nghĩ…", "Thinking…")}
    </div>
  );
}

function AssistantMessage({ message }) {
  const { tr } = useLanguage();
  const prefix = useId().replace(/:/g, "");
  const [openRank, setOpenRank] = useState(null);
  const [copied, setCopied] = useState(false);
  const mode = modeOf(message);
  const meta = mode ? MODES[mode] : null;
  const citations = message.citations || [];
  const ranks = new Set(citations.map((c) => Number(c.rank)));
  const open = citations.find((c) => Number(c.rank) === openRank);

  // "[2]" in the answer becomes a link we intercept and render as a small citation pill.
  const content = (message.content || "").replace(/\[(\d{1,3})\]/g, (full, n) =>
    ranks.has(Number(n)) ? `[${n}](#${prefix}-${n})` : full,
  );
  const renderLink = (href, label) => {
    if (!href?.startsWith(`#${prefix}-`)) return null;
    const rank = Number(href.slice(prefix.length + 2));
    return (
      <button
        type="button"
        onClick={() => setOpenRank(openRank === rank ? null : rank)}
        aria-label={tr(`Xem nguồn ${rank}`, `Show source ${rank}`)}
        className={`mx-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1 align-[1px] text-[11px] font-semibold transition-colors duration-200
          ${openRank === rank ? "bg-sage text-white" : "bg-sage-soft text-sage-dark hover:bg-sage-ring/60"}`}
      >
        {label}
      </button>
    );
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div className="group flex flex-col gap-3 animate-fade-up">
      {meta && (
        <div>
          <span className={`pill ${meta.tone}`} title={tr(...meta.hint)}>
            <Icon name={meta.icon} size={13} strokeWidth={2} />
            {tr(...meta.label)}
          </span>
        </div>
      )}

      <Markdown renderLink={renderLink}>{content}</Markdown>

      {citations.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {citations.map((c) => {
            const active = openRank === Number(c.rank);
            return (
              <button
                key={c.rank}
                type="button"
                aria-expanded={active}
                onClick={() => setOpenRank(active ? null : Number(c.rank))}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition-colors duration-200 ease-soft
                  ${active ? "border-sage-ring bg-sage-soft text-ink" : "border-line bg-white text-ink-soft hover:border-line-strong"}`}
              >
                <span className="font-semibold text-sage">{c.rank}</span>
                <span className="truncate">{c.doc_name}</span>
                {c.page != null && <span className="shrink-0 text-muted">· {tr("tr.", "p.")} {c.page}</span>}
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <div key={open.rank} className="rounded-2xl bg-[#F7F3EC] p-4 animate-fade-up">
          <div className="mb-2 flex items-center gap-2 text-xs text-muted">
            <Icon name="file" size={14} />
            <span className="truncate font-medium text-ink-soft">{open.doc_name}</span>
            {open.page != null && <span>· {tr("trang", "page")} {open.page}</span>}
            <button type="button" onClick={() => setOpenRank(null)} className="btn-icon ml-auto -my-1 h-7 w-7" aria-label={tr("Đóng nguồn", "Close source")}>
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto pr-1 scroll-soft">
            <Markdown small>{open.snippet}</Markdown>
          </div>
        </div>
      )}

      <div className="flex h-7 items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
        <button type="button" onClick={copy} className="btn-icon h-7 w-auto gap-1.5 px-2 text-xs">
          <Icon name={copied ? "check" : "copy"} size={14} />
          {copied ? tr("Đã sao chép", "Copied") : tr("Sao chép", "Copy")}
        </button>
      </div>
    </div>
  );
}

function Composer({ value, onChange, onSubmit, disabled, sending, hint }) {
  const { tr } = useLanguage();
  const ref = useRef(null);

  // grow with the text, up to ~6 lines
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  function onKeyDown(e) {
    // Enter sends, Shift+Enter breaks the line; never while an IME (Vietnamese Telex) is composing.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (value.trim()) onSubmit();
    }
  }

  return (
    <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-4 sm:pb-4 md:px-8 md:pb-6">
      <form
        onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(); }}
        className="mx-auto flex max-w-[760px] items-end gap-2 rounded-[22px] 2xl:max-w-[840px] min-[1920px]:max-w-[920px] border border-line bg-white p-2 pl-4 shadow-soft transition-[border-color,box-shadow] duration-200 ease-soft focus-within:border-sage-ring focus-within:shadow-[0_0_0_4px_rgba(185,201,190,0.28)]"
      >
        <label htmlFor="ask" className="sr-only">{tr("Câu hỏi", "Question")}</label>
        <textarea
          id="ask"
          ref={ref}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={tr("Hỏi về số liệu, chỉ số hoặc so sánh giữa các năm…", "Ask about figures, ratios or year-on-year changes…")}
          className="max-h-[168px] min-h-[24px] flex-1 resize-none bg-transparent py-2 text-base leading-6 md:text-[15px] min-[1920px]:text-base text-ink placeholder:text-muted/70 focus:outline-none"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          aria-label={tr("Gửi câu hỏi", "Send question")}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sage text-white transition-[background-color,transform,opacity] duration-200 ease-soft hover:bg-sage-dark active:scale-95 disabled:opacity-40"
        >
          {sending
            ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
            : <Icon name="send" size={18} strokeWidth={2.1} />}
        </button>
      </form>
      <p className="mx-auto mt-2 max-w-[760px] text-balance text-center text-xs text-muted">{hint}</p>
    </div>
  );
}
