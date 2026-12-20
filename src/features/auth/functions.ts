import { createServerFn } from "@tanstack/react-start";
import type { Viewer } from "./types";

export const getViewerFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<Viewer> => {
		const { getViewer } = await import("./auth.server");
		return getViewer();
	},
);
