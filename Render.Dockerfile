FROM node:22-bookworm-slim AS node
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY client client
COPY index.html postcss.config.js ./
RUN npm run build
COPY realtime/package*.json realtime/
RUN npm install --prefix realtime --omit=dev --no-audit --no-fund

FROM python:3.11-slim-bookworm
WORKDIR /app
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY requirements.txt .
RUN grep -Ev '^(black|docker)==' requirements.txt >/tmp/runtime.txt && pip install --no-cache-dir -r /tmp/runtime.txt && useradd -m app && mkdir -p /keys/signing /keys/verification && chown -R app /keys && ln -s /keys/signing signing && ln -s /keys/verification verification && node -v
COPY --from=node /app/dist dist
COPY --from=node /app/realtime/node_modules realtime/node_modules
COPY realtime realtime
COPY db db
COPY backend backend
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 JUDGING_ENABLED=0 API_URL=http://127.0.0.1:8000 REALTIME_URL=http://127.0.0.1:3000 REALTIME_BIND=127.0.0.1 PORT=10000
USER app
CMD ["python","-m","backend.preview"]
