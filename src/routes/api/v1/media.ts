import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { isSignedInActor } from "#/modules/auth/contracts/actor";
import {
	MEDIA_UPLOAD_MAX_BYTES,
	uploadMediaForActor,
} from "#/modules/media/application/media.service.server";
import { apiError, apiJson } from "#/server/http/api-response.server";

function readString(form: FormData, key: string): string | undefined {
	const value = form.get(key);
	return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export const Route = createFileRoute("/api/v1/media")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "media:write");
				if (scopeError) return scopeError;

				let form: FormData;
				try {
					form = await request.formData();
				} catch {
					return apiError(
						400,
						"invalid_body",
						"Request body must be multipart/form-data",
					);
				}
				const file = form.get("file");
				if (!(file instanceof File)) {
					return apiError(400, "invalid_body", "file is required");
				}
				if (file.size > MEDIA_UPLOAD_MAX_BYTES) {
					return apiError(
						413,
						"file_too_large",
						`file exceeds ${Math.floor(MEDIA_UPLOAD_MAX_BYTES / 1024 / 1024)}MB limit`,
					);
				}
				const folder = readString(form, "folder") ?? "";
				if (!folder) {
					return apiError(400, "invalid_body", "folder is required");
				}
				const tags = (readString(form, "tags") ?? "")
					.split(",")
					.map((tag) => tag.trim())
					.filter(Boolean);
				const ownerType = readString(form, "ownerType");
				const ownerId = readString(form, "ownerId");
				const kind = readString(form, "kind");
				const description = readString(form, "description");
				const fileName =
					readString(form, "fileName") ?? (file.name || "upload.bin");

				try {
					const result = await uploadMediaForActor(actor, {
						file: Buffer.from(await file.arrayBuffer()),
						fileName,
						folder,
						tags,
						ownerType,
						ownerId,
						kind,
						customMetadata: description ? { description } : undefined,
					});
					return apiJson(result, { status: 201 });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
