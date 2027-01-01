import {
	API_KEY_SCOPE_META,
	API_KEY_SCOPES,
} from "@dam/contracts/auth/api-key";
import { getOpenApiDocument } from "@dam/server-kit/http/openapi.server";
import { describe, expect, test } from "@rstest/core";

describe("API contract sync", () => {
	test("API key scope metadata covers every declared scope", () => {
		expect(Object.keys(API_KEY_SCOPE_META).sort()).toEqual(
			[...API_KEY_SCOPES].sort(),
		);
		for (const scope of API_KEY_SCOPES) {
			expect(API_KEY_SCOPE_META[scope].label.length).toBeGreaterThan(0);
			expect(API_KEY_SCOPE_META[scope].description.length).toBeGreaterThan(0);
		}
	});

	test("API key scopes include P1 capabilities", () => {
		expect(API_KEY_SCOPES).toEqual(
			expect.arrayContaining([
				"experiences:read",
				"experiences:write",
				"share:read",
				"share:write",
				"api-keys:read",
				"api-keys:write",
				"github:read",
			]),
		);
	});

	test("OpenAPI documents all P1 paths and methods", () => {
		const doc = getOpenApiDocument();
		const paths = doc.paths as Record<string, Record<string, unknown>>;
		const expected: Record<string, string[]> = {
			"/api/v1/projects/{id}": ["get", "put", "delete"],
			"/api/v1/site": ["get", "patch"],
			"/api/v1/site/reset": ["post"],
			"/api/v1/experiences": ["get", "post"],
			"/api/v1/experiences/{id}": ["put", "delete"],
			"/api/v1/experiences/reorder": ["post"],
			"/api/v1/share-links": ["get", "post"],
			"/api/v1/share-links/{id}": ["patch", "delete"],
			"/api/v1/api-keys": ["get", "post"],
			"/api/v1/api-keys/{id}": ["patch", "delete"],
			"/api/v1/github/projects": ["get"],
			"/api/v1/github/repos/{owner}/{repo}": ["get"],
			"/api/v1/github/repos/{owner}/{repo}/commits": ["get"],
			"/api/v1/github/repos/{owner}/{repo}/commits/{sha}": ["get"],
			"/api/v1/github/repos/{owner}/{repo}/activity": ["get"],
			"/api/v1/github/repos/{owner}/{repo}/readme": ["get"],
			"/api/v1/github/repos/{owner}/{repo}/code": ["get"],
			"/api/v1/github/language-stats": ["get"],
		};
		for (const [path, methods] of Object.entries(expected)) {
			const operations = paths[path];
			expect(operations, path).toBeDefined();
			for (const method of methods) {
				expect(
					operations[method],
					`${method.toUpperCase()} ${path}`,
				).toBeDefined();
			}
		}
		expect(doc.components.schemas.ApiKeyScope.enum).toEqual([
			...API_KEY_SCOPES,
		]);
	});
});
