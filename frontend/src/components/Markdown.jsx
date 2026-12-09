import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Markdown for answers and source snippets. Tables scroll inside a soft frame;
 * links open in a new tab. `renderLink(href, children)` may intercept links (used
 * for in-answer citation markers like [1]).
 */
export default function Markdown({ children, small = false, renderLink }) {
  return (
    <div className={`md ${small ? "md-sm" : ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ node, ...props }) => (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Bảng số liệu">
              <table {...props} />
            </div>
          ),
          a: ({ node, href, children: label, ...props }) =>
            renderLink?.(href, label) ?? (
              <a {...props} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
            ),
        }}
      >
        {children || ""}
      </ReactMarkdown>
    </div>
  );
}
