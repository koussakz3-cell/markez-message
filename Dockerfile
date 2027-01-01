FROM node:20-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY . .

USER node
EXPOSE 3000
# Run database migrations when a persistent PostgreSQL URL is attached.
# Without a database, keep the documented limited-mode startup.
CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then npm run migrate || exit $?; else echo 'DATABASE_URL absent: démarrage en mode limité.'; fi; exec node server.js"]
