# Image untuk API. Frontend di-serve terpisah oleh nginx (lihat deploy/nginx.conf)
# karena hasil build-nya statis.
#
# Catatan: API memakai `node_modules` di root repo (Express, Prisma, JWT, dsb.
# tercatat di package.json root), jadi build dan runtime sama-sama dari root.

# --- Stage 1: build ---
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY server ./server
RUN npx prisma generate --schema server/prisma/schema.prisma \
  && npm run build:api

# --- Stage 2: runtime ---
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Client Prisma hasil generate dan CLI `prisma` (devDependency) tidak ikut
# `npm ci --omit=dev`, padahal keduanya dibutuhkan saat start: client untuk
# query, CLI untuk `migrate deploy`.
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=build /app/node_modules/prisma ./node_modules/prisma
# Client Prisma hasil generate ada di `node_modules/.prisma` (bukan `@prisma`),
# tanpa ini `@prisma/client` hanya berisi stub dan gagal saat start.
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/server/dist ./server/dist
COPY server/prisma ./server/prisma
# Root package.json memakai `type: module`, sedangkan hasil `tsc` server adalah
# CommonJS (lihat `server/package.json`). Tanpa file ini Node membaca
# `server/dist/*.js` sebagai ES module dan gagal dengan `exports is not defined`.
COPY server/package.json ./server/package.json

# Runtime berjalan sebagai `node` (non-root). Hanya folder unggahan (dan HOME
# untuk cache/checkpoint Prisma) yang perlu bisa ditulis; kode aplikasi tetap
# milik root. Volume kosong `tsb-uploads` mewarisi ownership ini dari image.
RUN mkdir -p /app/uploads /home/node \
  && chown node:node /app/uploads /home/node
ENV HOME=/home/node
USER node

# `$$` tidak di-unescape oleh Docker di HEALTHCHECK (beda dengan CMD), jadi
# pakai `$` tunggal agar port tetap dibaca dari env saat container berjalan.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-4000}/api/health" >/dev/null 2>&1 || exit 1

# `migrate deploy` aman diulang: migrasi yang sudah tercatat tidak dijalankan lagi.
CMD ["sh", "-c", "npx prisma migrate deploy --schema server/prisma/schema.prisma && node server/dist/server.js"]
