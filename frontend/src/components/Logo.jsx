/** Finsight mark: a soft sage tile with an "F". */
export default function Logo({ size = 28, withName = false, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
        <rect width="28" height="28" rx="9" fill="#4E6B5A" />
        <path d="M9 19.5V8.5h10.5M9 14h8" stroke="#FAF7F2" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {withName && <span className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Finsight</span>}
    </span>
  );
}
