# Build from the repository root: docker build -f deploy/docker/Dockerfile .
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
# The browser signs in at this URL, so it is built into the frontend.
ARG NEON_AUTH_URL=""
ENV NEON_AUTH_URL=$NEON_AUTH_URL
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY data ./data
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
