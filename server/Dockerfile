FROM node:20-alpine

WORKDIR /app

COPY package*.json .npmrc ./
RUN npm ci --omit=dev

COPY src ./src
COPY data/seed ./data/seed

EXPOSE 3000

CMD ["node", "src/index.js"]
