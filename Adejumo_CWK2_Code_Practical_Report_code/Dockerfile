# Multi-stage build for Node.js backend
FROM node:18-alpine AS backend-builder
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --only=production

FROM node:18-alpine AS backend
WORKDIR /app/server
COPY --from=backend-builder /app/server/node_modules ./node_modules
COPY server/ .
EXPOSE 5000
CMD ["node", "index.js"]

# React frontend build
FROM node:18-alpine AS frontend-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ .
RUN npm run build

# Production frontend server
FROM nginx:alpine AS frontend
COPY --from=frontend-builder /app/client/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]

