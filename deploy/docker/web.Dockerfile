# 本地 docker compose 的 Web 开发容器（也用于 migrate 一次性任务）；构建上下文为仓库根目录
FROM node:24-slim

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --prod=false
RUN pnpm db:generate

ENV NODE_ENV=development
EXPOSE 3000
CMD ["pnpm", "dev:domain"]
