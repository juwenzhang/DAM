const API_VERSION = "v1";

export interface ApiSuccessBody<T> {
	data: T;
}

export interface ApiErrorBody {
	error: {
		code: string;
		message: string;
		details?: unknown;
	};
}

export interface ApiJsonOptions {
	status?: number;
	cacheControl?: string;
	headers?: HeadersInit;
}

/** 统一 `/api/v1` JSON 响应：版本头 + 稳定 `{ data }` 信封 */
export function apiJson<T>(data: T, options: ApiJsonOptions = {}): Response {
	const headers = new Headers(options.headers);
	headers.set("Content-Type", "application/json; charset=utf-8");
	headers.set("X-API-Version", API_VERSION);
	headers.set("Cache-Control", options.cacheControl ?? "no-store");
	return new Response(JSON.stringify({ data }), {
		status: options.status ?? 200,
		headers,
	});
}

/** 统一 `/api/v1` 错误响应：`{ error: { code, message, details? } }` */
export function apiError(
	status: number,
	code: string,
	message: string,
	details?: unknown,
	headers?: HeadersInit,
): Response {
	const body: ApiErrorBody = {
		error: {
			code,
			message,
			...(details === undefined ? {} : { details }),
		},
	};
	const responseHeaders = new Headers(headers);
	responseHeaders.set("Content-Type", "application/json; charset=utf-8");
	responseHeaders.set("X-API-Version", API_VERSION);
	responseHeaders.set("Cache-Control", "no-store");
	return new Response(JSON.stringify(body), {
		status,
		headers: responseHeaders,
	});
}

export type IntQueryResult =
	| { ok: true; value: number }
	| { ok: false; message: string };

export function parseIntQuery(
	searchParams: URLSearchParams,
	name: string,
	options: { defaultValue: number; min: number; max: number },
): IntQueryResult {
	const raw = searchParams.get(name);
	if (raw === null || raw.trim() === "") {
		return { ok: true, value: options.defaultValue };
	}
	if (!/^-?\d+$/.test(raw.trim())) {
		return { ok: false, message: `${name} must be an integer` };
	}
	const value = Number(raw);
	if (
		!Number.isSafeInteger(value) ||
		value < options.min ||
		value > options.max
	) {
		return {
			ok: false,
			message: `${name} must be between ${options.min} and ${options.max}`,
		};
	}
	return { ok: true, value };
}
