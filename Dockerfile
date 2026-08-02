# React + TypeScript のlint・テスト・本番ビルドを再現するCI用イメージ。
FROM node:20-bookworm-slim AS build

WORKDIR /app

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
RUN npm run lint && npm test && npm run build

FROM nginx:1.27-alpine AS preview
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
