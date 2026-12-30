import {
	deleteDataStoreBaseChunks,
	deleteDataStoreDocumentChunks,
} from "./data-store.server";
import { createGraphStoreAdapterFromUrl } from "./graph-store.server";
import { sanitizeStorageError } from "./storage-urls";
import { createVectorStoreAdapterFromUrl } from "./vector-store.server";

export interface ExternalStorageUrls {
	dataStoreUrl: string | null;
	vectorStoreUrl: string | null;
	graphStoreUrl: string | null;
}

function warnCleanup(label: string, error: unknown): void {
	console.warn(`[knowledge] 清理 ${label} 失败：`, sanitizeStorageError(error));
}

function vectorAdapterFor(url: string | null) {
	if (!url) return null;
	try {
		return createVectorStoreAdapterFromUrl(url);
	} catch (error) {
		warnCleanup("vector-store 连接串解析", error);
		return null;
	}
}

function graphAdapterFor(url: string | null) {
	if (!url) return null;
	try {
		return createGraphStoreAdapterFromUrl(url);
	} catch (error) {
		warnCleanup("graph-store 连接串解析", error);
		return null;
	}
}

/** 删除文档时清理 data-store / vector-store / graph-store 中的对应数据（尽力而为） */
export async function removeDocumentFromExternalStores(input: {
	documentId: string;
	storage: ExternalStorageUrls;
}): Promise<void> {
	const tasks: Array<Promise<void>> = [];
	if (input.storage.dataStoreUrl) {
		tasks.push(
			deleteDataStoreDocumentChunks(
				input.storage.dataStoreUrl,
				input.documentId,
			),
		);
	}
	const vectorAdapter = vectorAdapterFor(input.storage.vectorStoreUrl);
	if (vectorAdapter) tasks.push(vectorAdapter.deleteDocument(input.documentId));
	const graphAdapter = graphAdapterFor(input.storage.graphStoreUrl);
	if (graphAdapter) tasks.push(graphAdapter.deleteDocument(input.documentId));
	const labels = ["data-store", "vector-store", "graph-store"];
	const results = await Promise.allSettled(tasks);
	results.forEach((result, index) => {
		if (result.status === "rejected") {
			warnCleanup(labels[index] ?? "外部存储", result.reason);
		}
	});
}

/** 删除工作区时清理其知识库 base 在外部存储中的全部数据（尽力而为） */
export async function removeBasesFromExternalStores(input: {
	baseIds: readonly string[];
	storage: ExternalStorageUrls;
}): Promise<void> {
	if (input.baseIds.length === 0) return;
	const tasks: Array<Promise<void>> = [];
	if (input.storage.dataStoreUrl) {
		tasks.push(
			deleteDataStoreBaseChunks(input.storage.dataStoreUrl, input.baseIds),
		);
	}
	const vectorAdapter = vectorAdapterFor(input.storage.vectorStoreUrl);
	if (vectorAdapter) tasks.push(vectorAdapter.deleteBases(input.baseIds));
	const graphAdapter = graphAdapterFor(input.storage.graphStoreUrl);
	if (graphAdapter) tasks.push(graphAdapter.deleteBases(input.baseIds));
	const labels = ["data-store", "vector-store", "graph-store"];
	const results = await Promise.allSettled(tasks);
	results.forEach((result, index) => {
		if (result.status === "rejected") {
			warnCleanup(labels[index] ?? "外部存储", result.reason);
		}
	});
}
