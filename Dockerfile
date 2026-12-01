# For hosting outside Netlify: one container with the API, the web app and a local database.
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY web/package*.json web/
RUN npm --prefix web install
COPY . .
RUN npm --prefix web run build
ENV PORT=8787 DATA_DIR=/data
VOLUME /data
EXPOSE 8787
CMD ["node", "server/src/local.js"]
