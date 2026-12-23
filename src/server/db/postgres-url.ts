/**
 * 规范化 PostgreSQL 连接串。
 *
 * Supabase 池化连接串使用 `sslmode=require`。pg-connection-string 2.14+
 * 默认把 `require` 当成 `verify-full` 处理，会对 Supabase 证书链报
 * `self-signed certificate in certificate chain`。显式加上
 * `uselibpqcompat=true` 后按 libpq 语义处理（`require` = 强制加密、不校验证书链），
 * 与 Prisma 6 引擎原本的行为一致。
 */
export function normalizePostgresUrl(raw: string | undefined | null): string {
	const value = raw?.trim();
	if (!value) return "";
	try {
		const url = new URL(value);
		if (
			url.searchParams.get("sslmode") === "require" &&
			!url.searchParams.has("uselibpqcompat")
		) {
			url.searchParams.set("uselibpqcompat", "true");
		}
		return url.toString();
	} catch {
		return value;
	}
}
