FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
ENV PATH="/app/.venv/bin:$PATH"
COPY . .
CMD ["sh", "-c", "alembic upgrade head && uvicorn main:App --host 0.0.0.0 --port ${PORT:-8000}"]