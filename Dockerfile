FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
ENV PATH="/app/.venv/bin:$PATH"
ENV PYTHONUNBUFFERED=1
EXPOSE 8000
COPY . .
CMD ["sh", "-c", "echo '[startup] Running migrations...' && alembic upgrade head && echo \"[startup] Starting uvicorn on port ${PORT:-8000}...\" && exec uvicorn main:App --host 0.0.0.0 --port ${PORT:-8000}"]