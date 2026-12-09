// Tiny API client for the Finsight backend. All paths are same-origin (Vite proxies
// /api to FastAPI in development; Caddy does it in production).

const BASE = "/api";
let identityPromise = null;

// One guest bootstrap for all concurrent requests in this tab. Every visitor has an
// identity (guest or member) carried by an HttpOnly cookie plus a CSRF token.
function ensureIdentity() {
  if (!identityPromise) {
    identityPromise = fetch(`${BASE}/auth/guest`, { method: "POST", credentials: "same-origin" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.detail || "Không khởi tạo được phiên làm việc.");
        return body;
      })
      .catch((error) => {
        identityPromise = null; // allow a retry on the next action
        throw error;
      });
  }
  return identityPromise;
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function errorMessage(data, status) {
  const detail = data?.detail;
  if (Array.isArray(detail)) {
    // FastAPI validation errors: keep the readable part ("Value error, Email không hợp lệ.")
    return detail.map((d) => String(d.msg || "").replace(/^Value error,\s*/i, "")).join(" ");
  }
  if (typeof detail === "string" && detail) return detail;
  return `Yêu cầu thất bại (${status}).`;
}

async function request(path, options = {}) {
  const needsIdentity = !path.startsWith("/auth/config") && path !== "/health";
  const identity = needsIdentity ? await ensureIdentity() : null;
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});
  if (identity && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-FinAI-CSRF", identity.csrf_token);
  }
  const res = await fetch(`${BASE}${path}`, { ...options, headers, credentials: "same-origin" });
  if (res.status === 401 && needsIdentity) identityPromise = null;
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(errorMessage(data, res.status), res.status);
  return data;
}

const json = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// login / register / Google replace the cookie: adopt the identity (and CSRF token) they return.
async function become(path, body) {
  const identity = await request(path, json(body));
  identityPromise = Promise.resolve(identity);
  return identity;
}

export const api = {
  // {user_id, status: "guest"|"member", email, display_name, has_password, google, csrf_token}
  me: () => ensureIdentity(),
  authConfig: () => request("/auth/config"),
  login: (email, password) => become("/auth/login", { email, password }),
  register: (email, password) => become("/auth/register", { email, password }),
  loginGoogle: (credential) => become("/auth/google", { credential }),
  logout: async () => {
    await request("/auth/logout", { method: "POST" });
    identityPromise = null; // the next request starts a fresh guest
  },

  listSessions: () => request("/sessions"),
  createSession: (name, description = "") => request("/sessions", json({ name, description })),
  getSession: (id) => request(`/sessions/${id}`),
  deleteSession: (id) => request(`/sessions/${id}`, { method: "DELETE" }),

  listDocuments: (id) => request(`/sessions/${id}/documents`),
  getValidation: (id, docId) => request(`/sessions/${id}/documents/${docId}/validation`),
  uploadDocument: (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/sessions/${id}/documents`, { method: "POST", body: form });
  },
  deleteDocument: (id, docId) => request(`/sessions/${id}/documents/${docId}`, { method: "DELETE" }),

  getHistory: (id) => request(`/sessions/${id}/chat`),
  // -> {answer, citations: [{rank, doc_id, doc_name, page, score, snippet}], mode}
  ask: (id, question) => request(`/sessions/${id}/chat`, json({ question })),
};

// The sidebar lists sessions; pages that create or delete one ask it to reload.
export const SESSIONS_CHANGED = "finsight:sessions";
export const notifySessionsChanged = () => window.dispatchEvent(new Event(SESSIONS_CHANGED));
