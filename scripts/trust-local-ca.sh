#!/bin/sh
# 从本地 docker compose 的 Caddy 容器导出内部 CA 根证书并安装到系统信任库。
# 仅处理证书信任；/etc/hosts 与浏览器访问地址需按 docs/guides/local-docker.md 配置。
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CERT_DIR="$ROOT_DIR/certs"
CERT_FILE="$CERT_DIR/caddy-root.crt"

mkdir -p "$CERT_DIR"
docker compose -f "$ROOT_DIR/docker-compose.yml" cp \
	caddy:/data/caddy/pki/authorities/local/root.crt "$CERT_FILE"

case "$(uname -s)" in
	Darwin)
		echo "信任证书需要管理员权限（macOS Keychain）"
		sudo security add-trusted-cert -d -r trustRoot \
			-k /Library/Keychains/System.keychain "$CERT_FILE"
		;;
	Linux)
		sudo cp "$CERT_FILE" /usr/local/share/ca-certificates/dam-caddy-root.crt
		sudo update-ca-certificates
		;;
	*)
		echo "已导出证书到 $CERT_FILE，请手动将其加入系统信任库"
		;;
esac

echo "Caddy 根证书已导出并信任：$CERT_FILE"
