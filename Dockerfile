# syntax=docker/dockerfile:1
# Build stage: install all deps, compile TypeScript.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Runtime stage: production deps only, no shell tools needed, non-root, read-only friendly.
FROM node:22-alpine
ENV NODE_ENV=production \
    NUSA_TRANSPORT=http \
    NUSA_HTTP_HOST=0.0.0.0 \
    NUSA_HTTP_PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY data ./data
USER node
EXPOSE 3000
# NUSA_HTTP_API_KEY and NUSA_HTTP_ALLOWED_HOSTS are REQUIRED because the container binds 0.0.0.0;
# the server refuses to start without them. Example:
#   docker run --read-only --cap-drop ALL -p 127.0.0.1:3000:3000 \
#     -e NUSA_HTTP_API_KEY=... -e NUSA_HTTP_ALLOWED_HOSTS=localhost:3000,localhost ghcr.io/OWNER/nusa-mcp
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
