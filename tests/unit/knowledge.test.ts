import {
	chunkKnowledgeBlocks,
	estimateTokens,
	type KnowledgeBlock,
} from "@dam/domain/knowledge/blocks";
import {
	evaluateKeywordCoverage,
	parseExpectedKeywords,
	parseJudgeScore,
	summarizeEvalResults,
} from "@dam/domain/knowledge/evaluation";
import {
	ndcgAtK,
	precisionAtK,
	recallAtK,
	reciprocalRank,
} from "@dam/domain/knowledge/metrics";
import {
	cosineSimilarity,
	reciprocalRankFusion,
	scoreKeywordMatch,
} from "@dam/domain/knowledge/ranking";
import { summarizeQueryLogs } from "@dam/knowledge/analytics.server";
import {
	buildIndexedChunks,
	embeddingTextForChunk,
} from "@dam/knowledge/chunking";
import {
	createGraphStoreAdapterFromUrl,
	extractGraphTerms,
	extractQueryGraphTerms,
} from "@dam/knowledge/graph-store.server";
import {
	detectKnowledgeDocumentKind,
	loadHtmlBlocks,
	loadMarkdownBlocks,
	loadTextBlocks,
} from "@dam/knowledge/loaders.server";
import {
	detectMediaFileKind,
	profileDocumentResources,
} from "@dam/knowledge/resources";
import {
	describeStorageUrl,
	parseStorageUrl,
	sanitizeStorageError,
} from "@dam/knowledge/storage-urls";
import {
	buildWorkspaceConfigView,
	decryptSecret,
	encryptSecret,
	inferProvider,
	maskSecret,
	missingRolesForResources,
	parseStoredWorkspaceConfig,
	resolveWorkspaceProviders,
	storedConfigToJson,
} from "@dam/knowledge/workspace-config.server";
import { describe, expect, test } from "@rstest/core";

describe("knowledge chunking", () => {
	test("estimates tokens with CJK weighted heavier than latin", () => {
		expect(estimateTokens("")).toBe(0);
		expect(estimateTokens("你好世界")).toBe(4);
		expect(estimateTokens("hello world")).toBe(3);
	});

	test("splits blocks by heading and records heading path", () => {
		const blocks: KnowledgeBlock[] = [
			{ type: "heading", text: "第一章", level: 1 },
			{ type: "paragraph", text: "这是第一段内容。" },
			{ type: "heading", text: "小节", level: 2 },
			{ type: "paragraph", text: "这是小节内容。" },
			{ type: "heading", text: "第二章", level: 1 },
			{ type: "paragraph", text: "这是第二章内容。" },
		];
		const chunks = chunkKnowledgeBlocks(blocks, {
			maxChars: 900,
			overlapChars: 0,
		});
		expect(chunks.length).toBe(3);
		expect(chunks[0]?.headingPath).toBe("第一章");
		expect(chunks[1]?.headingPath).toBe("第一章 > 小节");
		expect(chunks[2]?.headingPath).toBe("第二章");
		expect(chunks[0]?.content).toContain("第一段");
	});

	test("keeps tables and code blocks intact and splits long text", () => {
		const longText = "这是一段很长的文本。".repeat(120);
		const blocks: KnowledgeBlock[] = [
			{ type: "heading", text: "表格", level: 1 },
			{ type: "table", text: "| A | B |\n| --- | --- |\n| 1 | 2 |" },
			{ type: "heading", text: "代码", level: 1 },
			{ type: "code", text: "const answer = 42;\nconsole.log(answer);" },
			{ type: "heading", text: "长文", level: 1 },
			{ type: "paragraph", text: longText },
		];
		const chunks = chunkKnowledgeBlocks(blocks, {
			maxChars: 600,
			overlapChars: 80,
		});
		const tableChunk = chunks.find((chunk) => chunk.blockType === "table");
		expect(tableChunk?.content).toBe("| A | B |\n| --- | --- |\n| 1 | 2 |");
		const codeChunk = chunks.find((chunk) => chunk.blockType === "code");
		expect(codeChunk?.content).toContain("console.log(answer);");
		const longChunks = chunks.filter((chunk) => chunk.headingPath === "长文");
		expect(longChunks.length).toBeGreaterThan(1);
		expect(longChunks.every((chunk) => chunk.content.length <= 720)).toBe(true);
	});

	test("builds indexed chunks with stable hashes and embedding text", () => {
		const blocks: KnowledgeBlock[] = [
			{ type: "heading", text: "标题", level: 1 },
			{ type: "paragraph", text: "正文内容。" },
		];
		const chunks = buildIndexedChunks(blocks);
		expect(chunks.length).toBe(1);
		expect(chunks[0]?.contentHash).toMatch(/^[0-9a-f]{64}$/);
		expect(chunks[0] && embeddingTextForChunk(chunks[0])).toContain("标题");
	});
});

describe("document loaders", () => {
	test("parses markdown blocks including heading, code, table, list and image", () => {
		const markdown = [
			"---",
			"title: demo",
			"---",
			"# 标题",
			"",
			"段落内容，带[链接](https://example.com)。",
			"",
			"![示意图](https://example.com/a.png)",
			"",
			"## 列表",
			"- 第一项",
			"- 第二项",
			"",
			"```ts",
			"const x = 1;",
			"```",
			"",
			"| 列 A | 列 B |",
			"| --- | --- |",
			"| 1 | 2 |",
		].join("\n");
		const blocks = loadMarkdownBlocks(markdown);
		expect(
			blocks.some((block) => block.type === "heading" && block.text === "标题"),
		).toBe(true);
		expect(
			blocks.some((block) => block.type === "heading" && block.level === 2),
		).toBe(true);
		expect(
			blocks.some(
				(block) => block.type === "code" && block.meta?.language === "ts",
			),
		).toBe(true);
		expect(
			blocks.some(
				(block) => block.type === "table" && block.text.includes("列 A"),
			),
		).toBe(true);
		expect(
			blocks.some(
				(block) => block.type === "list" && block.text.includes("- 第一项"),
			),
		).toBe(true);
		expect(
			blocks.some(
				(block) => block.type === "image" && block.text.includes("示意图"),
			),
		).toBe(true);
		expect(
			blocks.some((block) => block.text.includes("（https://example.com）")),
		).toBe(true);
		expect(blocks.some((block) => block.text.includes("title: demo"))).toBe(
			false,
		);
	});

	test("parses plain text paragraphs", () => {
		const blocks = loadTextBlocks("第一段\n\n第二段\n\n第三段");
		expect(blocks.length).toBe(3);
		expect(blocks[1]?.text).toBe("第二段");
	});

	test("parses html headings and paragraphs", () => {
		const html = `<!doctype html><html><body><article><h1>站点介绍</h1><p>这是第一段介绍文字，包含足够的内容用于阅读模式解析。</p><h2>能力</h2><p>博客与作品集。</p></article></body></html>`;
		const blocks = loadHtmlBlocks(html);
		expect(blocks.some((block) => block.text.includes("站点介绍"))).toBe(true);
		expect(blocks.some((block) => block.text.includes("这是第一段"))).toBe(
			true,
		);
		expect(blocks.some((block) => block.text.includes("博客与作品集"))).toBe(
			true,
		);
	});

	test("detects supported document kinds", () => {
		expect(detectKnowledgeDocumentKind("notes.md")).toBe("markdown");
		expect(detectKnowledgeDocumentKind("doc.pdf")).toBe("pdf");
		expect(detectKnowledgeDocumentKind("doc.docx")).toBe("docx");
		expect(detectKnowledgeDocumentKind("page.html")).toBe("html");
		expect(detectKnowledgeDocumentKind("random.bin")).toBeNull();
		expect(detectKnowledgeDocumentKind("no-ext", "application/pdf")).toBe(
			"pdf",
		);
	});
});

describe("knowledge ranking", () => {
	test("computes cosine similarity", () => {
		expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
		expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
		expect(cosineSimilarity([1, 2], [1])).toBe(0);
		expect(cosineSimilarity([], [])).toBe(0);
	});

	test("fuses ranked lists with reciprocal rank fusion", () => {
		const fused = reciprocalRankFusion(
			[
				[
					{ id: "a", score: 0.9 },
					{ id: "b", score: 0.8 },
				],
				[
					{ id: "b", score: 5 },
					{ id: "c", score: 4 },
				],
			],
			{ k: 60 },
		);
		expect(fused[0]?.id).toBe("b");
		expect(fused.map((item) => item.id).sort()).toEqual(["a", "b", "c"]);
	});

	test("scores Chinese and English keyword matches", () => {
		const match = scoreKeywordMatch(
			"Service Worker 的离线缓存会预缓存应用壳资源",
			"离线缓存",
		);
		const unrelated = scoreKeywordMatch("项目经历与工作经历", "离线缓存");
		expect(match).toBeGreaterThan(0);
		expect(unrelated).toBe(0);
		expect(scoreKeywordMatch("PWA Offline Cache", "offline")).toBeGreaterThan(
			0,
		);
	});
});

describe("knowledge evaluation metrics", () => {
	test("computes recall, precision, mrr and ndcg", () => {
		const retrieved = ["a", "x", "b", "y"];
		const relevant = ["a", "b"];
		expect(recallAtK(retrieved, relevant, 2)).toBe(0.5);
		expect(precisionAtK(retrieved, relevant, 2)).toBe(0.5);
		expect(reciprocalRank(retrieved, relevant)).toBe(1);
		expect(reciprocalRank(["x", "a"], relevant)).toBe(0.5);
		expect(reciprocalRank(["x"], relevant)).toBe(0);
		expect(ndcgAtK(retrieved, relevant, 4)).toBeGreaterThan(0);
		expect(ndcgAtK(retrieved, relevant, 4)).toBeLessThanOrEqual(1);
		expect(ndcgAtK(["a", "b"], ["a", "b"], 2)).toBeCloseTo(1);
		expect(recallAtK(retrieved, [], 4)).toBe(0);
	});
});
describe("knowledge resource profiling", () => {
	test("blocks documents with images, video or audio unless matching models exist", () => {
		const markdown =
			'# 设计文档\n![架构图](https://example.com/arch.png)\n<video src="demo.mp4"></video>';
		const profile = profileDocumentResources({
			kind: "markdown",
			fileName: "design.md",
			content: new TextEncoder().encode(markdown),
		});
		expect(profile.hasImage).toBe(true);
		expect(profile.hasVideo).toBe(true);
		expect(profile.hasAudio).toBe(false);
		expect(profile.requiredRoles).toEqual(["vision", "video"]);
		expect(profile.labels).toContain("图片");
		expect(profile.labels).toContain("视频");
	});

	test("detects audio resources and scanned PDFs", () => {
		const audioProfile = profileDocumentResources({
			kind: "html",
			fileName: "page.html",
			content: new TextEncoder().encode('<audio src="voice.m4a"></audio>'),
		});
		expect(audioProfile.requiredRoles).toEqual(["audio"]);
		const pdf = new TextEncoder().encode(
			"%PDF-1.4 ... /Subtype /Image /Width 100 ...",
		);
		const scanned = profileDocumentResources({
			kind: "pdf",
			fileName: "scan.pdf",
			content: pdf,
			extractedTextLength: 12,
		});
		expect(scanned.hasImage).toBe(true);
		expect(scanned.scannedPdf).toBe(true);
		expect(scanned.requiredRoles).toEqual(["vision"]);
	});

	test("detects docx embedded media and direct media uploads", () => {
		const docx = profileDocumentResources({
			kind: "docx",
			fileName: "report.docx",
			content: new TextEncoder().encode("PK...word/media/image1.png..."),
		});
		expect(docx.hasImage).toBe(true);
		expect(detectMediaFileKind("demo.mp4")).toBe("video");
		expect(detectMediaFileKind("voice.m4a")).toBe("audio");
		expect(detectMediaFileKind("notes.md")).toBeNull();
	});

	test("text-only documents require no extra model roles", () => {
		const profile = profileDocumentResources({
			kind: "markdown",
			fileName: "plain.md",
			content: new TextEncoder().encode("# 标题\n只有文字内容"),
		});
		expect(profile.requiredRoles).toEqual([]);
	});
});

describe("rag workspace configuration", () => {
	test("encrypts secrets and never exposes plaintext in views", () => {
		const encrypted = encryptSecret("sk-demo-secret-12345678");
		expect(encrypted.startsWith("v1:")).toBe(true);
		expect(encrypted).not.toContain("sk-demo-secret");
		expect(decryptSecret(encrypted)).toBe("sk-demo-secret-12345678");
		expect(decryptSecret("broken")).toBeNull();
		expect(maskSecret("sk-demo-secret-12345678")).toBe("sk-••••5678");

		const stored = parseStoredWorkspaceConfig(
			JSON.parse(
				JSON.stringify(
					storedConfigToJson({
						models: {
							chat: {
								provider: "openai",
								baseUrl: "https://api.openai.com/v1",
								model: "gpt-4o-mini",
								apiKeyEncrypted: encrypted,
								temperature: 0.3,
							},
							embedding: {
								provider: "openai",
								baseUrl: "https://api.openai.com/v1",
								model: "text-embedding-3-small",
								apiKeyEncrypted: encrypted,
							},
						},
						storage: {
							dataStoreUrlEncrypted: encryptSecret(
								"postgresql://user:pass@db.example.com:5432/app",
							),
							vectorStoreUrlEncrypted: encryptSecret(
								"postgresql://user:pass@vec.example.com:5432/vec",
							),
						},
					}),
				),
			),
		);
		const view = buildWorkspaceConfigView(stored);
		expect(view.ready).toBe(true);
		expect(view.missingRoles).toEqual([]);
		expect(view.models.chat?.source).toBe("workspace");
		expect(view.models.chat?.configured).toBe(true);
		expect(view.models.chat?.apiKeyHint).toBe("sk-••••5678");
		expect(view.models.chat?.temperature).toBe(0.3);
		expect(view.models.vision?.configured).toBe(false);
		expect(view.storage.dataStoreHost).toBe("db.example.com:5432");
		expect(view.storage.vectorStoreHost).toBe("vec.example.com:5432");
		expect(JSON.stringify(view)).not.toContain("user:pass");
		expect(JSON.stringify(view)).not.toContain("sk-demo-secret");

		const providers = resolveWorkspaceProviders(stored);
		expect(providers.chat?.config.apiKey).toBe("sk-demo-secret-12345678");
		expect(providers.embedding?.config.model).toBe("text-embedding-3-small");
		expect(providers.rerank).toBeNull();
		expect(providers.storage.dataStoreUrl).toContain("db.example.com");
	});

	test("reports missing model roles for requested resources", () => {
		const encrypted = encryptSecret("sk-test-secret-value");
		const stored = {
			models: {
				vision: {
					baseUrl: "https://api.openai.com/v1",
					model: "gpt-4o",
					apiKeyEncrypted: encrypted,
				},
			},
		};
		expect(missingRolesForResources(stored, ["vision", "video"])).toEqual([
			"video",
		]);
	});
});

describe("rag analytics aggregation", () => {
	test("returns empty analytics with a 14-day zero window", () => {
		const analytics = summarizeQueryLogs([], new Date("2026-12-29T08:00:00Z"));
		expect(analytics.totalQueries).toBe(0);
		expect(analytics.daily).toHaveLength(14);
		expect(analytics.daily.every((day) => day.count === 0)).toBe(true);
		expect(analytics.recent).toEqual([]);
		expect(analytics.topQuestions).toEqual([]);
	});

	test("aggregates rates, latency, citations and top questions", () => {
		const now = new Date("2026-12-29T12:00:00Z");
		const rows = [
			{
				id: "1",
				question: "PWA 离线缓存",
				retrievalMode: "hybrid",
				chatUsed: true,
				citationsCount: 2,
				latencyMs: 100,
				createdAt: new Date("2026-12-29T10:00:00Z"),
			},
			{
				id: "2",
				question: "PWA 离线缓存",
				retrievalMode: "keyword",
				chatUsed: false,
				citationsCount: 0,
				latencyMs: 200,
				createdAt: new Date("2026-12-29T09:00:00Z"),
			},
			{
				id: "3",
				question: "如何配置模型",
				retrievalMode: "hybrid",
				chatUsed: true,
				citationsCount: 4,
				latencyMs: 300,
				createdAt: new Date("2026-12-28T09:00:00Z"),
			},
		];
		const analytics = summarizeQueryLogs(rows, now);
		expect(analytics.totalQueries).toBe(3);
		expect(analytics.chatUsedRate).toBe(0.667);
		expect(analytics.noCitationCount).toBe(1);
		expect(analytics.modeCounts).toEqual({ hybrid: 2, keyword: 1 });
		expect(analytics.avgLatencyMs).toBe(200);
		expect(analytics.p95LatencyMs).toBe(300);
		expect(analytics.avgCitations).toBe(2);
		expect(analytics.daily[analytics.daily.length - 1]).toEqual({
			date: "2026-12-29",
			count: 2,
		});
		expect(analytics.daily[analytics.daily.length - 2]).toEqual({
			date: "2026-12-28",
			count: 1,
		});
		expect(analytics.topQuestions[0]).toEqual({
			question: "PWA 离线缓存",
			count: 2,
		});
		expect(analytics.recent[0]?.id).toBe("1");
	});
});

describe("rag golden set evaluation", () => {
	test("parses expected keywords with dedupe and mixed separators", () => {
		expect(
			parseExpectedKeywords("PWA，离线缓存、Service Worker; pwa\n  "),
		).toEqual(["PWA", "离线缓存", "Service Worker"]);
		expect(parseExpectedKeywords("")).toEqual([]);
	});

	test("evaluates keyword coverage across answer and citations", () => {
		const result = evaluateKeywordCoverage(
			"站点支持 PWA 离线访问。",
			["Service Worker 缓存策略"],
			["PWA", "Service Worker", "数据库分片"],
		);
		expect(result.hits).toEqual(["PWA", "Service Worker"]);
		expect(result.misses).toEqual(["数据库分片"]);
		expect(result.hitRate).toBe(0.667);
		expect(evaluateKeywordCoverage("任意回答", [], []).hitRate).toBe(0);
	});

	test("parses judge model JSON and plain text scores", () => {
		expect(parseJudgeScore('{"score": 8.5, "reason": "引用完整"}')).toEqual({
			score: 8.5,
			reason: "引用完整",
		});
		expect(
			parseJudgeScore('```json\n{"score": 12, "reason": "满分"}\n```'),
		).toEqual({ score: 10, reason: "满分" });
		expect(parseJudgeScore("评分：7/10，回答基本准确")).toEqual({
			score: 7,
			reason: "评分：7/10，回答基本准确",
		});
		expect(parseJudgeScore("模型没有返回数字")).toEqual({
			score: null,
			reason: "模型没有返回数字",
		});
		expect(parseJudgeScore(null)).toEqual({ score: null, reason: null });
	});

	test("aggregates evaluation results and ignores rows without keywords in keyword rate", () => {
		const metrics = summarizeEvalResults([
			{
				keywordHitRate: 1,
				keywordTotal: 2,
				judgeScore: 8,
				citationsCount: 3,
				chatUsed: true,
				latencyMs: 100,
				error: null,
			},
			{
				keywordHitRate: 0.5,
				keywordTotal: 2,
				judgeScore: 6,
				citationsCount: 1,
				chatUsed: false,
				latencyMs: 300,
				error: null,
			},
			{
				keywordHitRate: 0,
				keywordTotal: 0,
				judgeScore: null,
				citationsCount: 0,
				chatUsed: false,
				latencyMs: 200,
				error: "模型调用失败",
			},
		]);
		expect(metrics.caseCount).toBe(3);
		expect(metrics.keywordHitRate).toBe(0.75);
		expect(metrics.avgJudgeScore).toBe(7);
		expect(metrics.avgCitations).toBe(2);
		expect(metrics.chatUsedRate).toBe(0.333);
		expect(metrics.citationCoverageRate).toBe(0.667);
		expect(metrics.avgLatencyMs).toBe(200);
		expect(metrics.errorCount).toBe(1);
		expect(summarizeEvalResults([]).avgJudgeScore).toBeNull();
	});
});

describe("custom rag storage", () => {
	test("parses data, vector drivers and neo4j connection urls", () => {
		const qdrant = parseStorageUrl(
			"vector",
			"qdrant://secret-key@q.example.com:6333?collection=my_docs",
		);
		expect(qdrant.kind).toBe("vector");
		if (qdrant.kind === "vector") {
			expect(qdrant.driver).toBe("qdrant");
			expect(qdrant.endpoint).toBe("http://q.example.com:6333");
			expect(qdrant.apiKey).toBe("secret-key");
			expect(qdrant.collection).toBe("my_docs");
		}

		const milvus = parseStorageUrl(
			"vector",
			"milvus://token-123@m.example.com",
		);
		if (milvus.kind === "vector") {
			expect(milvus.driver).toBe("milvus");
			expect(milvus.endpoint).toBe("http://m.example.com:19530");
			expect(milvus.apiKey).toBe("token-123");
			expect(milvus.collection).toBe("dam_rag_chunks");
		}

		const weaviate = parseStorageUrl(
			"vector",
			"weaviate://user:pass@w.example.com?tls=true",
		);
		if (weaviate.kind === "vector") {
			expect(weaviate.driver).toBe("weaviate");
			expect(weaviate.endpoint).toBe("https://w.example.com:443");
			expect(weaviate.username).toBe("user");
			expect(weaviate.password).toBe("pass");
		}

		const pinecone = parseStorageUrl(
			"vector",
			"pinecone://pc-key@idx.example.pinecone.io",
		);
		if (pinecone.kind === "vector") {
			expect(pinecone.driver).toBe("pinecone");
			expect(pinecone.endpoint).toBe("https://idx.example.pinecone.io");
			expect(pinecone.apiKey).toBe("pc-key");
		}

		const pgvector = parseStorageUrl(
			"vector",
			"postgresql://user:pass@vec.example.com:5432/vec",
		);
		if (pgvector.kind === "vector") {
			expect(pgvector.driver).toBe("pgvector");
			expect(pgvector.host).toBe("vec.example.com:5432");
		}

		const http = parseStorageUrl("vector", "https://vec.example.com/");
		if (http.kind === "vector") {
			expect(http.driver).toBe("http");
			expect(http.endpoint).toBe("https://vec.example.com");
		}
	});

	test("parses neo4j graph store urls and rejects unsupported schemes", () => {
		const graph = parseStorageUrl(
			"graph",
			"neo4j://neo4j:secret@neo.example.com:7474/db/neo4j",
		);
		expect(graph.kind).toBe("graph");
		if (graph.kind === "graph") {
			expect(graph.driver).toBe("neo4j");
			expect(graph.endpoint).toBe("http://neo.example.com:7474/db/neo4j");
			expect(graph.database).toBe("neo4j");
			expect(graph.host).toBe("neo.example.com:7474");
		}
		const secure = parseStorageUrl(
			"graph",
			"neo4j+s://neo4j:secret@neo.example.com:7474?database=rag",
		);
		if (secure.kind === "graph") {
			expect(secure.endpoint).toBe("https://neo.example.com:7474/db/rag");
			expect(secure.database).toBe("rag");
		}
		expect(() =>
			parseStorageUrl("graph", "bolt://neo4j:secret@neo.example.com:7687"),
		).toThrow(/不支持 bolt/);
		expect(() =>
			parseStorageUrl("graph", "neo4j://neo.example.com:7474"),
		).toThrow(/用户名和密码/);
		expect(() =>
			parseStorageUrl("data", "mysql://user:pass@db.example.com/app"),
		).toThrow(/仅支持 postgres/);
		expect(() =>
			parseStorageUrl("vector", "qdrant://host:6333?collection=bad%20name"),
		).toThrow(/collection/);
		expect(() =>
			parseStorageUrl("vector", "pinecone://idx.example.pinecone.io"),
		).toThrow(/apiKey|pinecone/);
	});

	test("describes storage drivers without exposing credentials", () => {
		expect(
			describeStorageUrl("vector", "qdrant://secret-key@q.example.com:6333"),
		).toEqual({ driver: "qdrant", host: "q.example.com:6333" });
		expect(
			describeStorageUrl(
				"graph",
				"neo4j://neo4j:secret@neo.example.com:7474/db/neo4j",
			),
		).toEqual({ driver: "neo4j", host: "neo.example.com:7474" });
		const sanitized = sanitizeStorageError(
			new Error(
				"connect qdrant://secret@q.example.com failed and postgresql://u:p@db/x",
			),
		);
		expect(sanitized).not.toContain("secret@");
		expect(sanitized).not.toContain("u:p@");
		expect(sanitized).toContain("<url>");

		const stored = parseStoredWorkspaceConfig({
			models: {
				chat: {
					baseUrl: "https://api.deepseek.com/v1",
					model: "deepseek-chat",
					apiKeyEncrypted: encryptSecret("sk-deepseek-secret"),
				},
				embedding: {
					baseUrl: "https://api.openai.com/v1",
					model: "text-embedding-3-small",
					apiKeyEncrypted: encryptSecret("sk-openai-secret"),
				},
			},
			storage: {
				vectorStoreUrlEncrypted: encryptSecret(
					"qdrant://key@q.example.com:6333",
				),
				graphStoreUrlEncrypted: encryptSecret(
					"neo4j://neo4j:secret@neo.example.com:7474/db/neo4j",
				),
			},
		});
		const view = buildWorkspaceConfigView(stored);
		expect(view.models.chat?.provider).toBe("deepseek");
		expect(view.storage.vectorStoreDriver).toBe("qdrant");
		expect(view.storage.vectorStoreHost).toBe("q.example.com:6333");
		expect(view.storage.graphStoreConfigured).toBe(true);
		expect(view.storage.graphStoreDriver).toBe("neo4j");
		expect(view.storage.graphStoreHost).toBe("neo.example.com:7474");
		expect(JSON.stringify(view)).not.toContain("neo4j:secret");
		expect(inferProvider("https://api.deepseek.com/v1")).toBe("deepseek");
		expect(inferProvider("https://api.anthropic.com/v1")).toBe("anthropic");
		expect(inferProvider("https://api.hunyuan.cloud.tencent.com/v1")).toBe(
			"hunyuan",
		);
		expect(inferProvider("http://localhost:11434/v1")).toBe("ollama");
	});

	test("allows private model hosts only when explicitly enabled", async () => {
		const { assertHostAllowed } = await import(
			"@dam/server-kit/security/remote-network"
		);
		await expect(assertHostAllowed("localhost")).rejects.toThrow(/本地/);
		await expect(assertHostAllowed("127.0.0.1")).rejects.toThrow(/本地/);
		await expect(
			assertHostAllowed("localhost", { allowPrivate: true }),
		).resolves.toBeUndefined();
		await expect(
			assertHostAllowed("127.0.0.1", { allowPrivate: true }),
		).resolves.toBeUndefined();
		await expect(
			assertHostAllowed("metadata.google.internal", { allowPrivate: true }),
		).rejects.toThrow(/本地/);
	});

	test("uses Neo4j Query API for Aura and falls back when legacy endpoint is unavailable", async () => {
		const originalFetch = globalThis.fetch;
		try {
			const calls: Array<{ url: string; init?: RequestInit }> = [];
			globalThis.fetch = (async (
				input: RequestInfo | URL,
				init?: RequestInit,
			) => {
				const url = typeof input === "string" ? input : input.toString();
				calls.push({ url, init });
				if (url.endsWith("/query/v2")) {
					const body = JSON.parse(String(init?.body ?? "{}")) as {
						statement?: string;
					};
					if (body.statement?.includes("RETURN chunkId")) {
						return new Response(
							JSON.stringify({
								data: {
									fields: ["chunkId", "hits"],
									values: [["chunk-1", 4]],
								},
							}),
							{ status: 202 },
						);
					}
					return new Response(
						JSON.stringify({ data: { fields: [], values: [] } }),
						{ status: 202 },
					);
				}
				return new Response("not found", { status: 404 });
			}) as typeof fetch;

			const aura = createGraphStoreAdapterFromUrl(
				"https://neo4j:secret@abc123.databases.neo4j.io/db/neo4j",
			);
			expect(aura).not.toBeNull();
			await aura?.replaceDocumentChunks({
				baseId: "b1",
				workspaceId: "w1",
				documentId: "d1",
				chunks: [
					{
						chunkId: "c1",
						baseId: "b1",
						workspaceId: "w1",
						documentId: "d1",
						title: "PWA 离线缓存",
						headingPath: "缓存策略",
						page: null,
						content: "Service Worker 离线缓存策略与版本控制",
					},
				],
			});
			expect(calls.length).toBeGreaterThanOrEqual(2);
			expect(
				calls.every((call) => call.url.endsWith("/db/neo4j/query/v2")),
			).toBe(true);
			for (const call of calls) {
				const headers = call.init?.headers as Record<string, string>;
				expect(headers.Authorization).toMatch(/^Basic /);
				const body = JSON.parse(String(call.init?.body)) as {
					statement: string;
				};
				expect(body.statement).not.toContain("\n");
			}
			calls.length = 0;
			expect(
				await aura?.search({ terms: ["pwa"], baseIds: ["b1"], limit: 5 }),
			).toEqual([{ chunkId: "chunk-1", score: 4 }]);

			calls.length = 0;
			const legacy = createGraphStoreAdapterFromUrl(
				"neo4j://neo4j:secret@neo.example.com:7474/db/neo4j",
			);
			expect(
				await legacy?.search({ terms: ["pwa"], baseIds: ["b1"], limit: 5 }),
			).toEqual([{ chunkId: "chunk-1", score: 4 }]);
			expect(calls[0]?.url).toContain("/tx/commit");
			expect(calls.some((call) => call.url.endsWith("/query/v2"))).toBe(true);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	test("extracts bounded graph terms for chunks and queries", () => {
		const terms = extractGraphTerms({
			title: "PWA 离线缓存",
			headingPath: "缓存策略",
			content: "Service Worker 离线缓存策略与版本控制",
		});
		expect(terms).toContain("pwa");
		expect(terms).toContain("离线");
		expect(terms).toContain("service");
		expect(new Set(terms).size).toBe(terms.length);
		expect(terms.length).toBeLessThanOrEqual(40);
		const queryTerms = extractQueryGraphTerms("PWA 离线缓存");
		expect(queryTerms).toContain("pwa");
		expect(queryTerms).toContain("离线");
		expect(extractQueryGraphTerms("")).toEqual([]);
	});
});
