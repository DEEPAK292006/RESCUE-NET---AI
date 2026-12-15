# Build context: repository root (.)
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8000

WORKDIR /app

# Install AI Engine and Coordination API packages
COPY services/ai-engine /app/services/ai-engine
COPY services/api /app/services/api

RUN pip install --upgrade pip && \
    pip install -e /app/services/ai-engine && \
    pip install -e /app/services/api

# Train and persist reproducible AI model artifact inside the container image
RUN python -m rescuenet_ai.train

WORKDIR /app/services/api

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", 8000)}/health')" || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
