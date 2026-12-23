import type { RemoteToolResponse } from "#/modules/mcp/contracts/remote";

function jsonReplacer(_key: string, value: unknown): unknown {
	if (typeof value === "bigint") return value.toString();
	if (typeof value === "object" && value !== null) {
		const record = value as { _bsontype?: unknown; toString?: unknown };
		if (
			typeof record._bsontype === "string" &&
			typeof record.toString === "function" &&
			!(value instanceof Date) &&
			!Buffer.isBuffer(value)
		) {
			return record.toString.call(value);
		}
	}
	return value;
}

export function textResult(data: unknown): RemoteToolResponse {
	let text: string;
	try {
		text = JSON.stringify(data ?? null, jsonReplacer, 2);
	} catch {
		text = String(data ?? null);
	}
	return { content: [{ type: "text", text }] };
}

export function errorResult(message: string): RemoteToolResponse {
	return { content: [{ type: "text", text: message }], isError: true };
}

export function operationErrorResult(error: unknown): RemoteToolResponse {
	return errorResult(error instanceof Error ? error.message : String(error));
}
