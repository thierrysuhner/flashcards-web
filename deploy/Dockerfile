# Flashcards web application (Express on Node.js 22, SQLite via the built-in node:sqlite)
# Build context: project root.
FROM node:22-slim

WORKDIR /app

# Dependencies first, so this layer is reused while only src/ changes.
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts

# Application code.
COPY src ./src

# Data folder: a named volume lives here and the non-root user node owns it.
RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

# Fixed in-container settings. The host port is chosen in docker-compose.yml and is
# never passed into the container.
ENV PORT=3000 \
    DATABASE_FILE=/app/data/flashcards.db \
    NODE_ENV=production

EXPOSE 3000

# main.js listens on 0.0.0.0 (Express default), which Docker needs.
CMD ["node", "src/main.js"]
