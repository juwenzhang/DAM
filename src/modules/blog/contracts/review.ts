export interface SubmitForReviewResult {
	slug: string;
	status: string;
	version: string;
	submittedAt: string;
	notificationCreated: boolean;
}

export interface ReviewPostInput {
	slug: string;
	action: "approve" | "reject";
	note?: string;
}

export interface ReviewPostResult {
	slug: string;
	action: "approve" | "reject";
	status: "published" | "draft";
	visibility: "public" | "private";
	version?: string;
	url: string;
	reviewNote?: string;
}
