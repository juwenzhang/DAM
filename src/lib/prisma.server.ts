import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
	__damPrisma?: PrismaClient;
};

export function isDatabaseConfigured(): boolean {
	return Boolean(process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL);
}

export function getPrisma(): PrismaClient {
	if (globalForPrisma.__damPrisma) return globalForPrisma.__damPrisma;
	const url =
		process.env.POSTGRES_PRISMA_URL ||
		process.env.POSTGRES_URL ||
		process.env.POSTGRES_URL_NON_POOLING;
	const client = new PrismaClient({
		datasourceUrl: url,
		log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
	});
	globalForPrisma.__damPrisma = client;
	return client;
}
