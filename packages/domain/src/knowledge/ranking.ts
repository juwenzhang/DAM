/**
 * 知识库检索排序纯函数：余弦相似度、关键词相关性、RRF 融合。
 */

export interface RankedItem {
	id: string;
	score: number;
}

export function cosineSimilarity(
	left: readonly number[],
	right: readonly number[],
): number {
	if (left.length === 0 || right.length === 0 || left.length !== right.length) {
		return 0;
	}
	let dot = 0;
	let leftNorm = 0;
	let rightNorm = 0;
	for (let index = 0; index < left.length; index += 1) {
		const a = left[index] ?? 0;
		const b = right[index] ?? 0;
		dot += a * b;
		leftNorm += a * a;
		rightNorm += b * b;
	}
	if (leftNorm === 0 || rightNorm === 0) return 0;
	return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function isCjk(char: string): boolean {
	const code = char.codePointAt(0) ?? 0;
	return (
		(code >= 0x3400 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff)
	);
}

/** 将查询拆成检索词：英文按单词，中文按二元组 + 原片段，保证短语与子串都能命中 */
export function deriveSearchTerms(query: string): string[] {
	const normalized = query.toLowerCase().trim();
	if (!normalized) return [];
	const terms = new Set<string>();
	const segments = normalized.split(/[^\p{L}\p{N}]+/u);
	for (const segment of segments) {
		if (!segment) continue;
		const cjkChars = [...segment].filter((char) => isCjk(char));
		if (cjkChars.length === segment.length) {
			if (segment.length <= 3) {
				if (segment.length >= 2) terms.add(segment);
				continue;
			}
			for (let index = 0; index < segment.length - 1; index += 1) {
				terms.add(segment.slice(index, index + 2));
			}
			terms.add(segment);
			continue;
		}
		if (segment.length >= 2) terms.add(segment);
		// 中英混合片段（如 "pwa 离线"）拆分后再处理
		for (const part of segment.match(/[\u3400-\u9fff]+|[a-z0-9]+/g) ?? []) {
			if (isCjk(part[0] ?? "")) {
				if (part.length >= 2) {
					for (let index = 0; index < part.length - 1; index += 1) {
						terms.add(part.slice(index, index + 2));
					}
				}
			} else if (part.length >= 2) {
				terms.add(part);
			}
		}
	}
	if (normalized.length >= 2) terms.add(normalized);
	return [...terms];
}

function countOccurrences(haystack: string, needle: string, max = 6): number {
	if (!haystack || !needle) return 0;
	let count = 0;
	let index = haystack.indexOf(needle);
	while (index !== -1 && count < max) {
		count += 1;
		index = haystack.indexOf(needle, index + needle.length);
	}
	return count;
}

/** 轻量关键词相关性打分：短语命中加权，检索词出现次数按长度加权 */
export function scoreKeywordMatch(text: string, query: string): number {
	const normalizedText = text.toLowerCase();
	const normalizedQuery = query.toLowerCase().trim();
	if (!normalizedText || !normalizedQuery) return 0;
	let score = 0;
	if (normalizedText.includes(normalizedQuery)) score += 6;
	const terms = deriveSearchTerms(normalizedQuery);
	for (const term of terms) {
		const hits = countOccurrences(normalizedText, term);
		if (hits === 0) continue;
		const weight = isCjk(term[0] ?? "") ? 1 : Math.min(4, term.length / 2);
		score += Math.min(hits, 5) * weight;
	}
	return score;
}

/** Reciprocal Rank Fusion：多路召回结果按排名融合 */
export function reciprocalRankFusion(
	lists: ReadonlyArray<readonly RankedItem[]>,
	options: { k?: number; weights?: readonly number[] } = {},
): RankedItem[] {
	const k = options.k ?? 60;
	const weights = options.weights ?? [];
	const scores = new Map<string, number>();
	lists.forEach((list, listIndex) => {
		const weight = weights[listIndex] ?? 1;
		const seen = new Set<string>();
		list.forEach((item, rankIndex) => {
			if (seen.has(item.id)) return;
			seen.add(item.id);
			const contribution = weight / (k + rankIndex + 1);
			scores.set(item.id, (scores.get(item.id) ?? 0) + contribution);
		});
	});
	return [...scores.entries()]
		.map(([id, score]) => ({ id, score }))
		.sort((left, right) => right.score - left.score);
}
