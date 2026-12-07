FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_LEGACY_CATEGORY_REDIRECT_STATUS
ENV NEXT_PUBLIC_LEGACY_CATEGORY_REDIRECT_STATUS=$NEXT_PUBLIC_LEGACY_CATEGORY_REDIRECT_STATUS
ENV NEXT_PUBLIC_API_URL=/api/v1 NEXT_PUBLIC_MEDIA_URL=/media API_INTERNAL_URL=http://be:3000/api/v1
RUN npm run build -- --webpack

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
