/**
 * 轻量 RAG 评测指标（检索侧确定性指标，供黄金集离线评测使用）。
 */

export function recallAtK(
	retrieved: readonly string[],
	relevant: readonly string[],
	k: number,
): number {
	if (relevant.length === 0) return 0;
	const top = new Set(retrieved.slice(0, Math.max(0, k)));
	let hits = 0;
	for (const id of relevant) {
		if (top.has(id)) hits += 1;
	}
	return hits / relevant.length;
}

export function precisionAtK(
	retrieved: readonly string[],
	relevant: readonly string[],
	k: number,
): number {
	const top = retrieved.slice(0, Math.max(0, k));
	if (top.length === 0) return 0;
	const relevantSet = new Set(relevant);
	let hits = 0;
	for (const id of top) {
		if (relevantSet.has(id)) hits += 1;
	}
	return hits / top.length;
}

export function reciprocalRank(
	retrieved: readonly string[],
	relevant: readonly string[],
): number {
	const relevantSet = new Set(relevant);
	const index = retrieved.findIndex((id) => relevantSet.has(id));
	return index === -1 ? 0 : 1 / (index + 1);
}

export function ndcgAtK(
	retrieved: readonly string[],
	relevant: readonly string[],
	k: number,
): number {
	const limit = Math.max(0, k);
	const relevantSet = new Set(relevant);
	let dcg = 0;
	let ideal = 0;
	const idealCount = Math.min(limit, relevantSet.size);
	for (let index = 0; index < limit; index += 1) {
		const discount = Math.log2(index + 2);
		const id = retrieved[index];
		if (id && relevantSet.has(id)) dcg += 1 / discount;
		if (index < idealCount) ideal += 1 / discount;
	}
	if (ideal === 0) return 0;
	return dcg / ideal;
}
