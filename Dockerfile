FROM node:26-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY public ./public
# The database lives in /data. Attach a permanent disk there, or data is lost on each update.
ENV NODE_ENV=production DATA_DIR=/data TRUST_PROXY=1
EXPOSE 3000
CMD ["node", "server/index.js"]
