# Build from the root of the repository: docker build -f docker/Dockerfile .
FROM node:26-alpine

ENV NODE_ENV=production

WORKDIR /usr/src/app/

COPY source/package.json source/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# source/.env is only a sample, so it isn't copied
COPY source/app.js ./
COPY source/app ./app
COPY source/public ./public
COPY source/views ./views

EXPOSE 3000

CMD ["node", "app.js"]
