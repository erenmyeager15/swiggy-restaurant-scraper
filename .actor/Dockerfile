FROM apify/actor-node:24-slim

COPY package*.json ./
RUN npm ci --include=dev --no-fund --no-audit

COPY . ./
RUN npm run build

CMD ["node", "dist/main.js"]
