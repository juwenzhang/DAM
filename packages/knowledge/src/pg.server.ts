import type { Client } from "pg";

export interface WithPgClientOptions {
	/** 单次查询超时（毫秒） */
	queryTimeoutMs?: number;
}

function needsSsl(connectionString: string): boolean {
	try {
		const parsed = new URL(connectionString);
		const sslmode = parsed.searchParams.get("sslmode") ?? "";
		if (
			sslmode === "require" ||
			sslmode === "verify-ca" ||
			sslmode === "verify-full"
		) {
			return true;
		}
		return /supabase|neon/i.test(parsed.hostname);
	} catch {
		return false;
	}
}

/** 建立一次性 PostgreSQL 连接并执行回调，结束时自动断开 */
export async function withPgClient<T>(
	connectionString: string,
	run: (client: Client) => Promise<T>,
	options: WithPgClientOptions = {},
): Promise<T> {
	const { Client: PgClient } = await import("pg");
	const client = new PgClient({
		connectionString,
		connectionTimeoutMillis: 8000,
		...(options.queryTimeoutMs
			? { query_timeout: options.queryTimeoutMs }
			: {}),
		...(needsSsl(connectionString)
			? { ssl: { rejectUnauthorized: false } }
			: {}),
	});
	await client.connect();
	try {
		return await run(client);
	} finally {
		await client.end().catch(() => undefined);
	}
}
