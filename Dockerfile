FROM node:26-alpine AS builder

WORKDIR /app

RUN npm install -g yarn@1.22.22

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile && yarn cache clean

COPY . .
RUN yarn build

# Production stage
FROM node:26-alpine

ENV NODE_ENV=production
ENV IGNORE_USERS_PATH=/data/ignore-users.json
ENV IGNORE_USERS_DIR=/data

WORKDIR /app

RUN npm install -g yarn@1.22.22

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production && yarn cache clean

COPY --from=builder /app/dist ./dist

RUN mkdir -p /data && chown -R node:node /app /data

USER node

VOLUME ["/data"]

CMD ["yarn", "start"]