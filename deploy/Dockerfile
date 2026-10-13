FROM node:24-bookworm-slim AS web
WORKDIR /build/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir -p data && chown node:node data
COPY server/ ./server/
COPY --from=web /build/web/dist ./web/dist/
USER node
EXPOSE 8080
CMD ["node", "server/index.mjs"]
