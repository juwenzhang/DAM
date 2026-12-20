export const SITE_TIME_ZONE = "Asia/Shanghai";

/** 格式化浏览器本地日期为 YYYY-MM-DD，避免 toISOString() 在凌晨取到 UTC 前一天 */
export function formatLocalDate(date: Date = new Date()): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/** 按指定时区格式化日期为 YYYY-MM-DD（服务端默认使用站点时区） */
export function formatDateInTimeZone(
	date: Date = new Date(),
	timeZone: string = SITE_TIME_ZONE,
): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	const pick = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return `${pick("year")}-${pick("month")}-${pick("day")}`;
}
