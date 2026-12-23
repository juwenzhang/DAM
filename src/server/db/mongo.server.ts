import type { Collection, Db, Document } from "mongodb";
import { MongoClient } from "mongodb";

const globalForMongo = globalThis as unknown as {
	__damMongoClient?: MongoClient;
	__damMongoClientPromise?: Promise<MongoClient>;
};

function getMongoUri(): string | null {
	return process.env.MONGODB_URI || null;
}

function getDbName(uri: string): string {
	try {
		const url = new URL(uri);
		const dbName = url.pathname.replace(/^\/+/, "");
		return dbName || "dam";
	} catch {
		return "dam";
	}
}

async function getClient(): Promise<MongoClient | null> {
	const uri = getMongoUri();
	if (!uri) return null;
	if (globalForMongo.__damMongoClientPromise) {
		return globalForMongo.__damMongoClientPromise;
	}
	const client = new MongoClient(uri, {
		serverSelectionTimeoutMS: 8_000,
	});
	globalForMongo.__damMongoClient = client;
	globalForMongo.__damMongoClientPromise = client.connect();
	try {
		return await globalForMongo.__damMongoClientPromise;
	} catch (error) {
		globalForMongo.__damMongoClientPromise = undefined;
		globalForMongo.__damMongoClient = undefined;
		console.warn(
			"[mongo] 连接失败，读模型降级：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

export async function getMongoDb(): Promise<Db | null> {
	const uri = getMongoUri();
	const client = await getClient();
	if (!client || !uri) return null;
	return client.db(getDbName(uri));
}

export async function getMongoCollection<T extends Document = Document>(
	name: string,
): Promise<Collection<T> | null> {
	const db = await getMongoDb();
	if (!db) return null;
	return db.collection<T>(name);
}
