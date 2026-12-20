# --- Build stage: compile TypeScript ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# --- Runtime stage: production dependencies + compiled JS only ---
FROM node:22-alpine
ENV NODE_ENV=production \
    DB_PATH=/data/orders.db
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# SQLite file lives on a volume mounted at /data; owned by the non-root node user
RUN mkdir -p /data && chown node:node /data
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/server.js"]
