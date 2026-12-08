# ---- Stage 1: build the React frontend ----
FROM node:20-alpine AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: FastAPI backend ----
FROM python:3.12-slim AS backend

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FASTEMBED_CACHE_PATH=/models \
    FINSIGHT_SESSIONS_DIR=/data/sessions

WORKDIR /app
COPY requirements-serve.txt .
RUN pip install --no-cache-dir -r requirements-serve.txt

COPY src ./src
COPY scripts ./scripts

RUN useradd -m app && mkdir -p /models /data/sessions && chown -R app /models /data
USER app

EXPOSE 8000
# One worker on purpose: rate limits, the embedding gate and background indexing
# live in process memory. --proxy-headers makes request.client.host the real
# visitor IP behind Caddy (otherwise every visitor shares one rate-limit bucket).
CMD ["uvicorn", "src.serving.app:app", "--host", "0.0.0.0", "--port", "8000", \
     "--workers", "1", "--proxy-headers", "--forwarded-allow-ips=*"]

# ---- Stage 3: Caddy serving the built frontend + proxying /api ----
FROM caddy:2-alpine AS web
COPY --from=frontend /fe/dist /srv
