export interface RemoteMcpConnection {
	type: string;
	url?: string;
	host?: string;
	port?: number;
	user?: string;
	password?: string;
	apiKey?: string;
	database?: string;
	ssl?: boolean;
}

export interface RemoteToolResponse {
	content: Array<{ type: "text"; text: string }>;
	isError?: boolean;
}

export interface RemoteToolInfo {
	name: string;
	description: string;
	descriptionEn: string;
}

export interface RemoteEngineMeta {
	key: string;
	label: string;
	port: string;
	scheme: string;
	secureScheme?: string;
	envKey: string;
	urlPlaceholder: string;
	showToken?: boolean;
	showDatabase?: boolean;
	databaseLabel?: string;
	databasePlaceholder?: string;
	databaseInUrl?: boolean;
	hostPlaceholder?: string;
}
