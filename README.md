# Finsight

**Ask questions about financial reports and get answers grounded in them, with citations.**

Finsight is a retrieval-augmented generation (RAG) app for financial documents.
You create a **session**, upload reports (PDF, Markdown or JSON), and chat with them.
Every answer is built from passages retrieved from *your* documents and cites them.
It is tuned for Vietnamese financial statements (balance sheet, income statement,
cash flow, *thuyết minh* notes) and works across languages: ask in English, retrieve
from a Vietnamese report, get the answer in the language you asked in.

The whole stack runs **CPU-only**. No GPU is needed.

## Features

- **Session workspaces.** Each session holds its own documents and chat history.
- **Multi-format ingestion.**
  - `.md` is indexed as-is. `.json` table exports are rendered to Markdown tables.
  - `.pdf` uses its embedded text layer (PyMuPDF).
  - `.docx` (Word) is read with the standard library: headings, lists and tables
    (merged cells kept aligned) become Markdown; saved page breaks become page markers.
    Legacy `.doc` must be re-saved as `.docx`.
  - Scanned PDFs (no text layer) can be OCR'd with **PaddleOCR-VL**, either offline
    (`python -m src.ocr`) or inside the API if `FINSIGHT_ENABLE_API_OCR=true`.
- **Hybrid retrieval.** Dense multilingual embeddings plus sparse **BM25**, fused with
  RRF in **Qdrant**. BM25 pins exact figures, account codes and years that dense
  vectors blur.
- **Finance-aware retrieval.**
  - *Routing* sends a question to the right statement, note or year.
  - *Graph-RAG* (NetworkX fact graph) fans a cross-year question out to every period.
  - *Whole-note expansion* assembles a long *thuyết minh* note instead of fragments.
  - Ratio questions (ROE, ROA, …) pull every statement the formula needs.
- **MMR** diversification and an optional **cross-encoder reranker**.
- **Grounded generation** with **Groq** (`llama-3.3-70b-versatile`). Answers carry
  citations and stay in the user's language.
- **Conversation memory.** Short-term context lives in Redis. Durable history lives in
  Postgres.
- **Accounts.** Guests can try the app right away. Registered users get scrypt-hashed
  passwords and revocable HttpOnly cookie sessions. Data is private to its owner.

## How it works

```
 ┌──────────────── INDEXING (on upload) ────────────────┐
 │                                                      │
 │  PDF / MD / JSON                                     │
 │      │                                               │
 │      ▼                                               │
 │  Parse → Markdown       PyMuPDF · JSON→table · OCR   │
 │      │                                               │
 │      ▼                                               │
 │  Section detection      statement / note / year      │
 │      │                                               │
 │      ▼                                               │
 │  Chunking               ~1800 chars, 250 overlap     │
 │      │                                               │
 │      ├──► dense vector  (multilingual-e5-large)  ─┐  │
 │      ├──► sparse vector (BM25)                   ─┼─► Qdrant
 │      └──► financial facts ─► fact graph (NetworkX)   │
 └──────────────────────────────────────────────────────┘

 ┌──────────────── ANSWERING (on question) ─────────────┐
 │                                                      │
 │  Question + recent turns (Redis)                     │
 │      │                                               │
 │      ▼                                               │
 │  Route to statement / note / year                    │
 │      │                                               │
 │      ▼                                               │
 │  Hybrid search (dense + BM25, RRF) → 50 candidates   │
 │      │                                               │
 │      ▼                                               │
 │  Graph fan-out · whole-note expansion                │
 │      │                                               │
 │      ▼                                               │
 │  MMR → top 8  (→ optional reranker)                  │
 │      │                                               │
 │      ▼                                               │
 │  Groq LLM → answer with citations                    │
 │      │                                               │
 │      ▼                                               │
 │  Saved to Postgres + Redis                           │
 └──────────────────────────────────────────────────────┘
```

### System architecture

```
 Browser ── React + Vite SPA
    │  HTTP  /api   (same-origin, HttpOnly cookie)
    ▼
 FastAPI + Uvicorn
    ├─ src/serving   auth, sessions, uploads, chat API
    ├─ src/rag       chunking, embeddings, retrieval, graph, LLM
    └─ src/ocr       PaddleOCR-VL pipeline (optional)
    │
    ├──► PostgreSQL   users, sessions, documents, chat history
    ├──► Qdrant       dense + sparse vectors
    ├──► Redis        short-term conversational memory
    ├──► disk         original uploads + normalized Markdown
    └──► Groq API     LLM generation
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite 5, Tailwind CSS, React Router, react-markdown |
| Backend | Python 3.10+, FastAPI, Uvicorn, Pydantic v2 |
| PDF parsing | PyMuPDF |
| OCR (optional) | PaddleOCR 3.7 / PaddleOCR-VL, PaddlePaddle (CPU), OpenCV |
| Dense embeddings | FastEmbed (ONNX, CPU), `intfloat/multilingual-e5-large` (1024-d). Hosted alternative: `AITeamVN/Vietnamese_Embedding` via the Hugging Face Inference API |
| Sparse embeddings | FastEmbed BM25 (`Qdrant/bm25`) |
| Vector DB | Qdrant 1.12 |
| Reranker (optional) | `jinaai/jina-reranker-v2-base-multilingual` via FastEmbed |
| Knowledge graph | NetworkX |
| LLM | Groq `llama-3.3-70b-versatile`, called over `httpx` |
| Relational DB | PostgreSQL 16, SQLAlchemy 2.0, psycopg 3 |
| Cache / memory | Redis 7 |
| Infra / CI | Docker Compose, GitHub Actions, pytest |

## Project structure

```
Finsight/
├── frontend/          React + Vite SPA
├── src/
│   ├── serving/       FastAPI app: config, auth, routes, DB, ingestion, memory
│   ├── rag/           chunking, embeddings, vector store, routing, graph, reranker, LLM
│   ├── ocr/           PaddleOCR-VL pipeline (CLI: python -m src.ocr)
│   ├── extraction/    financial statement extraction + validation
│   └── analysis/      financial ratio calculator
├── benchmark/         OCR, RAG and ViFinQA benchmarks
├── tests/             pytest suite
├── scripts/           maintenance scripts (re-index / migrate)
├── configs/           OCR config
├── docs/              auth guide, specs, deployment plan
└── docker-compose.yml Postgres + Qdrant + Redis
```

## Quick start (local development)

**Prerequisites:** Python 3.10+, Node.js 18+, Docker, a [Groq API key](https://console.groq.com/keys).

### 1. Start the infrastructure

```bash
docker compose up -d          # Postgres :5432 · Qdrant :6333 · Redis :6379
```

### 2. Configure

```bash
cp .env.example .env          # then set GROQ_API_KEY
```

### 3. Run the backend

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn src.serving.app:app --reload --port 8000
```

At startup the backend creates the database tables and the Qdrant collection. It
also downloads and warms up the embedding model. The download happens once.

- Health check: http://localhost:8000/api/health
- API docs (Swagger): http://localhost:8000/docs

### 4. Run the frontend

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173, proxies /api to :8000
```

Open http://localhost:5173. Create a session, upload a report, and ask a question.

### 5. Run the tests

```bash
pytest
```

## Configuration

All settings come from environment variables (or `.env`). See
[`.env.example`](.env.example) for the full list. The most important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | (none, required) | LLM access |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Generation model |
| `DATABASE_URL` / `QDRANT_URL` / `REDIS_URL` | localhost | Service endpoints |
| `FINSIGHT_EMBED_BACKEND` | `local` | `local` = FastEmbed on CPU; `api` = Hugging Face Inference API (needs `HF_API_TOKEN`) |
| `FINSIGHT_EMBED_MODEL` / `FINSIGHT_EMBED_DIM` | `multilingual-e5-large` / `1024` | Local dense model |
| `FINSIGHT_USE_HYBRID` | `true` | Dense + BM25 hybrid search |
| `FINSIGHT_USE_RERANKER` | `false` | Cross-encoder reranking (heaviest CPU stage) |
| `FINSIGHT_USE_ROUTING` / `FINSIGHT_USE_GRAPH` | `true` | Finance-aware routing / Graph-RAG |
| `FINSIGHT_ENABLE_API_OCR` | `false` | Run OCR inside the API for scanned PDFs (loads a 3–5 GB model) |
| `FINSIGHT_TOP_K` / `FINSIGHT_RETRIEVE_CANDIDATES` | `8` / `50` | Chunks sent to the LLM / candidates before MMR |
| `FINSIGHT_MAX_UPLOAD_MB` | `50` | Upload size limit |
| `FINSIGHT_CORS_ORIGINS` | localhost:5173 | Allowed browser origins |
| `FINAI_COOKIE_SECURE` | `false` | Set `true` when served over HTTPS |

### Memory footprint

The models run in RAM, so pick a profile that fits your machine:

| Profile | Settings | Approx. RAM (models) |
| --- | --- | --- |
| Quality | e5-large (1024-d), reranker on | ~3 GB |
| Default | e5-large (1024-d), reranker off | ~2.2 GB |
| Light | `paraphrase-multilingual-mpnet-base-v2` (768-d), reranker off | ~1.5 GB |
| Hosted | `FINSIGHT_EMBED_BACKEND=api` | lowest (dense embedding runs off the box) |

> **Changing the embedding model changes the vectors.** If the dimension changes,
> drop and recreate the Qdrant collection. Either way, re-upload your documents so
> they are embedded with the new model.

### Scanned PDFs

By default the API rejects scanned PDFs, because loading PaddleOCR-VL into the API
process can exhaust RAM. Use one of these instead:

1. **Offline:** run `python -m src.ocr ...`, then upload the resulting Markdown/JSON.
2. **In the API:** set `FINSIGHT_ENABLE_API_OCR=true` on a machine with plenty of RAM
   (or a GPU).

## API reference

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/guest` | Start or resume a guest session |
| `POST` | `/api/auth/register` | Register (keeps the guest's sessions) |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/logout` | Sign out |
| `POST` | `/api/sessions` | Create a session |
| `GET` | `/api/sessions` | List sessions |
| `GET` | `/api/sessions/{id}` | Session detail (+ documents) |
| `DELETE` | `/api/sessions/{id}` | Delete a session |
| `POST` | `/api/sessions/{id}/documents` | Upload a PDF / MD / JSON document |
| `GET` | `/api/sessions/{id}/documents` | List documents |
| `GET` | `/api/sessions/{id}/documents/{doc_id}` | Document detail / indexing status |
| `DELETE` | `/api/sessions/{id}/documents/{doc_id}` | Remove a document |
| `POST` | `/api/sessions/{id}/chat` | Ask a question (RAG) |
| `GET` | `/api/sessions/{id}/chat` | Chat history |
| `GET` | `/api/health` | Health and service status |

Interactive docs are served at `/docs`. Auth details are in [`docs/auth.md`](docs/auth.md).

## Deployment

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the plan to deploy Finsight as a
public website: a single VPS, Docker Compose, a Caddy reverse proxy with automatic
HTTPS, backups and monitoring.

## Migrating from the old prototype

If you used the earlier file-based prototype (JSON files + TF-IDF), rebuild those
sessions in Postgres + Qdrant from their original uploads:

```bash
python scripts/migrate_to_postgres.py
```
