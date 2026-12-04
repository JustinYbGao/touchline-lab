# Touchline Lab production image: the built front end plus the Node server that hosts the model endpoints.
# Build:  docker build -t touchline-lab .
# Run:    see docs/DEPLOYMENT_PLAN.md (the server refuses to start without its key, origin and access credentials).

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:server

FROM node:22-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DIST_DIR=/app/dist
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "dist-server/production.js"]
