# Railway Qdrant 向量存储服务；构建上下文为仓库根目录
# 也可在 Railway 直接使用 Docker Image qdrant/qdrant，无需此 Dockerfile
FROM qdrant/qdrant:v1.16.1

# Qdrant 默认监听 6333（HTTP/REST）与 6334（gRPC）；Railway HTTP Domain 目标端口填 6333
EXPOSE 6333

# 持久化目录 /qdrant/storage 需在 Railway 服务中挂载 Volume
