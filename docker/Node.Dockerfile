FROM node:22-alpine
WORKDIR /app
COPY realtime/package*.json ./
RUN npm install --no-audit --no-fund
COPY realtime realtime
USER node
