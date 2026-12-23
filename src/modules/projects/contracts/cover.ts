export interface ProjectCoverUploadResult {
	fileId?: string;
	path: string;
	url: string;
	mediaAssetId: string;
	width: number;
	height: number;
	size: number;
}

export interface ProjectCoverPreviewResult {
	dataUrl: string;
	source: "imglink" | "fallback";
	promptSource: "provided" | "ai" | "local";
	promptHash: string;
	prompt: string;
	mimeType: "image/webp";
	width: number;
	height: number;
	size: number;
}
