FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY schema.sql ./schema.sql
COPY migrations ./migrations
COPY admin-ui ./admin-ui
COPY data ./data
RUN mkdir -p /app/data/uploads
EXPOSE 3000
CMD ["npm", "start"]
