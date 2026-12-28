import { PrismaClient } from "@dam/server-kit/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { normalizePostgresUrl } from "./postgres-url";

const globalForPrisma = globalThis as unknown as {
	__damPrisma?: PrismaClient;
};

export function isDatabaseConfigured(): boolean {
	return Boolean(
		process.env.POSTGRES_PRISMA_URL ||
			process.env.POSTGRES_URL ||
			process.env.POSTGRES_URL_NON_POOLING,
	);
}

export function getPrisma(): PrismaClient {
	if (globalForPrisma.__damPrisma) return globalForPrisma.__damPrisma;
	const connectionString = normalizePostgresUrl(
		process.env.POSTGRES_PRISMA_URL ||
			process.env.POSTGRES_URL ||
			process.env.POSTGRES_URL_NON_POOLING,
	);
	const adapter = new PrismaPg({ connectionString });
	const client = new PrismaClient({
		adapter,
		log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
	});
	globalForPrisma.__damPrisma = client;
	return client;
}
