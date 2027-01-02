FROM node:20-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .

USER node
EXPOSE 3000

# Production must always pass through the guarded migration + readiness entry point.
# Missing DATABASE_URL or a failed migration stops the container instead of serving
# an application whose registration endpoints cannot persist accounts.
CMD ["node", "scripts/start.js"]
