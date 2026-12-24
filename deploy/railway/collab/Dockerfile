# Railway / Docker Compose 的 Hocuspocus 协作服务；构建上下文为仓库根目录
FROM node:24-slim

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV NODE_ENV=production
RUN corepack enable

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --prod=false
RUN pnpm db:generate
RUN pnpm --filter @dam/collab build

EXPOSE 1234
CMD ["pnpm", "--filter", "@dam/collab", "start"]
