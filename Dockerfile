# Voyago web app: the Express API serving the built React frontend on port 3000.

FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY backend/ ./
# server.js serves ../frontend/dist when it exists.
COPY --from=web /app/frontend/dist /app/frontend/dist
USER node
EXPOSE 3000
CMD ["node", "server.js"]
