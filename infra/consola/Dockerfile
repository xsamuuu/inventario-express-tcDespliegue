# Consola web del entorno. Solo lee: consulta la API de AWS, el servidor (por SSH) y Jenkins.
FROM node:22-alpine
RUN apk add --no-cache openssh-client
WORKDIR /consola
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 8083
CMD ["node", "server.js"]
