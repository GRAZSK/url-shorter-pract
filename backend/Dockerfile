FROM dockerhub.timeweb.cloud/library/node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 3333
CMD ["node", "src/server.js"]