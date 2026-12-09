import { Component } from "react";

/** Catches render errors so a bug in one page never leaves a blank screen. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("UI error:", error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="min-h-screen grid place-items-center bg-canvas p-6">
        <div className="w-full max-w-md rounded-3xl border border-line bg-white p-8 text-center shadow-soft">
          <h1 className="text-lg font-semibold text-ink">Đã xảy ra lỗi hiển thị</h1>
          <p className="mt-2 text-sm text-muted">Ứng dụng gặp sự cố ngoài dự kiến. Dữ liệu của bạn trên máy chủ không bị ảnh hưởng.</p>
          <p className="mt-3 break-words font-mono text-xs text-muted">{String(this.state.error?.message || this.state.error)}</p>
          <div className="mt-6 flex justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="btn-primary">Tải lại trang</button>
            <button type="button" onClick={() => { window.location.href = "/"; }} className="btn-ghost h-11">Về trang chủ</button>
          </div>
        </div>
      </div>
    );
  }
}
