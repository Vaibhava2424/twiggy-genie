FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/twiggy.sqlite
VOLUME ["/app/data"]
EXPOSE 3000

CMD ["npm", "start"]
