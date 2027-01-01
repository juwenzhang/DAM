export type NotificationTypeValue =
	| "POST_SUBMITTED"
	| "POST_APPROVED"
	| "POST_REJECTED"
	| "PERMISSION_REQUESTED"
	| "PERMISSION_APPROVED"
	| "PERMISSION_REJECTED"
	| "USER_REGISTERED"
	| "USER_ROLE_CHANGED"
	| "PERMISSION_UPDATED"
	| "POST_COLLABORATOR_INVITED"
	| "ANNOUNCEMENT"
	| "RELEASE_UPDATE";

export interface NotificationView {
	id: string;
	type: NotificationTypeValue;
	title: string;
	body: string;
	link: string | null;
	readAt: string | null;
	createdAt: string;
}

export type NotificationEmailResult =
	| { status: "sent"; id?: string }
	| { status: "skipped"; reason: string }
	| { status: "failed"; error: string; retryable?: boolean };
