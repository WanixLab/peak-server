# syntax=docker/dockerfile:1

# ---------- base ----------
FROM node:22.23.5-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma

# ---------- deps (all deps, for building & dev) ----------
FROM base AS deps
RUN npm ci
RUN npx prisma generate

# ---------- development (hot reload) ----------
FROM deps AS development
ENV NODE_ENV=development
COPY . .
EXPOSE 5000
CMD ["npm", "run", "start:dev"]

# ---------- build ----------
FROM deps AS build
COPY . .
RUN npm run build
RUN npm prune --omit=dev

# ---------- production runtime ----------
FROM node:22.23.5-alpine AS production
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/app.setting.json ./app.setting.json
# โฟลเดอร์ log ต้องเป็นของ user node ก่อน volume มาต่อ
RUN mkdir -p logs && chown node:node logs
EXPOSE 5000
USER node
CMD ["node", "dist/main.js"]
