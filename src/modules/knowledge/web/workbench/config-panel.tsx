import type {
	RagModelConfigInput,
	RagModelRole,
	RagModelTestResult,
	RagStorageKind,
	RagStorageTestResult,
	RagWorkspaceConfigView,
	RagWorkspaceSummary,
} from "@dam/contracts/knowledge/knowledge";
import {
	RAG_MODEL_ROLES,
	RAG_REQUIRED_MODEL_ROLES,
} from "@dam/contracts/knowledge/knowledge";
import {
	AlertCircle,
	CheckCircle2,
	Database,
	Loader2,
	Save,
} from "lucide-react";
import { useState } from "react";
import { useM } from "#/lib/locale";
import {
	testWorkspaceModelFn,
	testWorkspaceStorageFn,
	updateWorkspaceConfigFn,
} from "../functions";
import {
	errorMessage,
	wbCardClass,
	wbGhostButtonClass,
	wbInputClass,
	wbPrimaryButtonClass,
} from "./shared";

interface ModelFormState {
	baseUrl: string;
	model: string;
	apiKey: string;
	temperature: string;
}

function initialForms(
	config: RagWorkspaceConfigView,
): Record<RagModelRole, ModelFormState> {
	const forms = {} as Record<RagModelRole, ModelFormState>;
	for (const role of RAG_MODEL_ROLES) {
		const view = config.models[role];
		forms[role] = {
			baseUrl: view?.baseUrl ?? "",
			model: view?.model ?? "",
			apiKey: "",
			temperature:
				view?.temperature !== null && view?.temperature !== undefined
					? String(view.temperature)
					: "",
		};
	}
	return forms;
}

function parseTemperature(value: string): number | undefined {
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : undefined;
}

export function ConfigPanel({
	workspace,
	onConfigChanged,
}: {
	workspace: RagWorkspaceSummary;
	onConfigChanged: (view: RagWorkspaceConfigView) => void;
}) {
	const m = useM();
	const [forms, setForms] = useState<Record<RagModelRole, ModelFormState>>(() =>
		initialForms(workspace.config),
	);
	const [savingConfig, setSavingConfig] = useState(false);
	const [configMessage, setConfigMessage] = useState<string | null>(null);
	const [configError, setConfigError] = useState<string | null>(null);
	const [testingRole, setTestingRole] = useState<RagModelRole | null>(null);
	const [roleResults, setRoleResults] = useState<
		Partial<Record<RagModelRole, RagModelTestResult>>
	>({});

	const [dataStoreUrl, setDataStoreUrl] = useState("");
	const [vectorStoreUrl, setVectorStoreUrl] = useState("");
	const [graphStoreUrl, setGraphStoreUrl] = useState("");
	const [clearDataStore, setClearDataStore] = useState(false);
	const [clearVectorStore, setClearVectorStore] = useState(false);
	const [clearGraphStore, setClearGraphStore] = useState(false);
	const [savingStorage, setSavingStorage] = useState(false);
	const [storageMessage, setStorageMessage] = useState<string | null>(null);
	const [storageError, setStorageError] = useState<string | null>(null);
	const [testingStorage, setTestingStorage] = useState<RagStorageKind | null>(
		null,
	);
	const [storageResults, setStorageResults] = useState<
		Partial<Record<RagStorageKind, RagStorageTestResult>>
	>({});

	const roleMeta: Record<
		RagModelRole,
		{ label: string; desc: string; required: boolean; temperature: boolean }
	> = {
		chat: {
			label: m.rag_wb_config_role_chat(),
			desc: m.rag_wb_config_role_chat_desc(),
			required: RAG_REQUIRED_MODEL_ROLES.includes("chat"),
			temperature: true,
		},
		embedding: {
			label: m.rag_wb_config_role_embedding(),
			desc: m.rag_wb_config_role_embedding_desc(),
			required: RAG_REQUIRED_MODEL_ROLES.includes("embedding"),
			temperature: false,
		},
		rerank: {
			label: m.rag_wb_config_role_rerank(),
			desc: m.rag_wb_config_role_rerank_desc(),
			required: false,
			temperature: false,
		},
		judge: {
			label: m.rag_wb_config_role_judge(),
			desc: m.rag_wb_config_role_judge_desc(),
			required: false,
			temperature: true,
		},
		queryRewrite: {
			label: m.rag_wb_config_role_queryRewrite(),
			desc: m.rag_wb_config_role_queryRewrite_desc(),
			required: false,
			temperature: true,
		},
		vision: {
			label: m.rag_wb_config_role_vision(),
			desc: m.rag_wb_config_role_vision_desc(),
			required: false,
			temperature: false,
		},
		video: {
			label: m.rag_wb_config_role_video(),
			desc: m.rag_wb_config_role_video_desc(),
			required: false,
			temperature: false,
		},
		audio: {
			label: m.rag_wb_config_role_audio(),
			desc: m.rag_wb_config_role_audio_desc(),
			required: false,
			temperature: false,
		},
	};

	const updateForm = (
		role: RagModelRole,
		field: keyof ModelFormState,
		value: string,
	) => {
		setForms((previous) => ({
			...previous,
			[role]: { ...previous[role], [field]: value },
		}));
	};

	const buildModelInput = (role: RagModelRole): RagModelConfigInput => {
		const form = forms[role];
		return {
			baseUrl: form.baseUrl.trim(),
			model: form.model.trim(),
			apiKey: form.apiKey.trim() || undefined,
			temperature: roleMeta[role].temperature
				? parseTemperature(form.temperature)
				: undefined,
		};
	};

	const saveConfig = async () => {
		if (savingConfig) return;
		setSavingConfig(true);
		setConfigError(null);
		setConfigMessage(null);
		try {
			const models: Partial<Record<RagModelRole, RagModelConfigInput>> = {};
			for (const role of RAG_MODEL_ROLES) {
				const form = forms[role];
				const view = workspace.config.models[role];
				const baseUrl = form.baseUrl.trim();
				const model = form.model.trim();
				if (!baseUrl && !model) {
					if (view?.source === "workspace") {
						models[role] = { baseUrl: "", model: "", apiKey: "" };
					}
					continue;
				}
				const sameAsPlatform =
					view?.source === "platform" &&
					baseUrl === view.baseUrl.trim() &&
					model === view.model.trim();
				if (sameAsPlatform && !form.apiKey.trim()) continue;
				models[role] = buildModelInput(role);
			}
			const view = await updateWorkspaceConfigFn({
				data: { workspaceId: workspace.id, config: { models } },
			});
			setForms((previous) => {
				const next = { ...previous };
				for (const role of RAG_MODEL_ROLES) {
					next[role] = { ...next[role], apiKey: "" };
				}
				return next;
			});
			setConfigMessage(m.rag_wb_config_saved());
			onConfigChanged(view);
		} catch (error) {
			setConfigError(errorMessage(error, m.rag_wb_config_save_failed()));
		} finally {
			setSavingConfig(false);
		}
	};

	const testRole = async (role: RagModelRole) => {
		if (testingRole) return;
		setTestingRole(role);
		setRoleResults((previous) => {
			const next = { ...previous };
			delete next[role];
			return next;
		});
		try {
			const result = await testWorkspaceModelFn({
				data: {
					workspaceId: workspace.id,
					role,
					model: buildModelInput(role),
				},
			});
			setRoleResults((previous) => ({ ...previous, [role]: result }));
		} catch (error) {
			setRoleResults((previous) => ({
				...previous,
				[role]: {
					ok: false,
					message: errorMessage(error, m.rag_wb_config_save_failed()),
				},
			}));
		} finally {
			setTestingRole(null);
		}
	};

	const saveStorage = async () => {
		if (savingStorage) return;
		setSavingStorage(true);
		setStorageError(null);
		setStorageMessage(null);
		try {
			const view = await updateWorkspaceConfigFn({
				data: {
					workspaceId: workspace.id,
					config: {
						models: {},
						storage: {
							dataStoreUrl: dataStoreUrl.trim() || undefined,
							vectorStoreUrl: vectorStoreUrl.trim() || undefined,
							graphStoreUrl: graphStoreUrl.trim() || undefined,
							clearDataStore,
							clearVectorStore,
							clearGraphStore,
						},
					},
				},
			});
			setDataStoreUrl("");
			setVectorStoreUrl("");
			setGraphStoreUrl("");
			setClearDataStore(false);
			setClearVectorStore(false);
			setClearGraphStore(false);
			setStorageMessage(m.rag_wb_config_saved());
			onConfigChanged(view);
		} catch (error) {
			setStorageError(errorMessage(error, m.rag_wb_config_save_failed()));
		} finally {
			setSavingStorage(false);
		}
	};

	const testStorage = async (kind: RagStorageKind) => {
		if (testingStorage) return;
		const url =
			kind === "data"
				? dataStoreUrl.trim()
				: kind === "vector"
					? vectorStoreUrl.trim()
					: graphStoreUrl.trim();
		const cleared =
			kind === "data"
				? clearDataStore
				: kind === "vector"
					? clearVectorStore
					: clearGraphStore;
		if (cleared && !url) return;
		setTestingStorage(kind);
		setStorageResults((previous) => {
			const next = { ...previous };
			delete next[kind];
			return next;
		});
		try {
			const result = await testWorkspaceStorageFn({
				data: {
					workspaceId: workspace.id,
					kind,
					url: url || undefined,
				},
			});
			setStorageResults((previous) => ({ ...previous, [kind]: result }));
		} catch (error) {
			setStorageResults((previous) => ({
				...previous,
				[kind]: {
					ok: false,
					message: errorMessage(error, m.rag_wb_config_save_failed()),
				},
			}));
		} finally {
			setTestingStorage(null);
		}
	};

	const storageView = workspace.config.storage;

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-4xl space-y-5">
				<header className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 className="display-title text-xl font-bold text-(--ink)">
							{m.rag_wb_config_title()}
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							{m.rag_wb_config_desc()}
						</p>
					</div>
					<button
						type="button"
						disabled={savingConfig}
						className={wbPrimaryButtonClass}
						onClick={() => void saveConfig()}
					>
						{savingConfig ? (
							<Loader2 className="animate-spin" size={13} aria-hidden="true" />
						) : (
							<Save size={13} aria-hidden="true" />
						)}
						{savingConfig ? m.rag_wb_config_saving() : m.rag_wb_config_save()}
					</button>
				</header>

				{configMessage && (
					<p className="flex items-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs text-(--ink)">
						<CheckCircle2
							size={13}
							aria-hidden="true"
							className="text-(--sakura)"
						/>
						{configMessage}
					</p>
				)}
				{configError && (
					<p className="flex items-start gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs leading-5 text-(--sakura-deep)">
						<AlertCircle
							size={13}
							className="mt-0.5 shrink-0"
							aria-hidden="true"
						/>
						{configError}
					</p>
				)}

				<section className="space-y-3">
					<p className="text-[0.7rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)">
						{m.rag_wb_config_models()}
					</p>
					{RAG_MODEL_ROLES.map((role) => {
						const meta = roleMeta[role];
						const view = workspace.config.models[role];
						const form = forms[role];
						const result = roleResults[role];
						const apiKeyPlaceholder = view?.hasApiKey
							? view.apiKeyHint
								? m.rag_wb_config_api_key_placeholder_saved({
										hint: view.apiKeyHint,
									})
								: m.rag_wb_config_api_key_placeholder_platform()
							: m.rag_wb_config_api_key_placeholder();
						return (
							<section key={role} className={`${wbCardClass} p-4`}>
								<div className="flex flex-wrap items-start justify-between gap-2">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<h3 className="display-title text-sm font-bold text-(--ink)">
												{meta.label}
											</h3>
											<span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[0.58rem] text-(--ink-soft)">
												{meta.required
													? m.rag_wb_config_required()
													: m.rag_wb_config_optional()}
											</span>
											{view?.configured && view.source && (
												<span className="rounded-full border border-(--sakura)/40 bg-(--sakura)/10 px-2 py-0.5 font-mono text-[0.58rem] text-(--ink-soft)">
													{view.source === "platform"
														? m.rag_wb_config_source_platform()
														: m.rag_wb_config_source_workspace()}
												</span>
											)}
											{!view?.configured && (
												<span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[0.58rem] text-(--sakura-deep)">
													{m.rag_wb_build_cap_missing()}
												</span>
											)}
										</div>
										<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
											{meta.desc}
										</p>
									</div>
									<button
										type="button"
										disabled={testingRole !== null}
										className={wbGhostButtonClass}
										onClick={() => void testRole(role)}
									>
										{testingRole === role && (
											<Loader2
												className="animate-spin"
												size={12}
												aria-hidden="true"
											/>
										)}
										{testingRole === role
											? m.rag_wb_config_testing()
											: m.rag_wb_config_test()}
									</button>
								</div>
								<div className="mt-3 grid gap-3 md:grid-cols-2">
									<div>
										<label
											htmlFor={`rag-base-url-${role}`}
											className="block text-[0.66rem] text-(--ink-soft)"
										>
											{m.rag_wb_config_base_url()}
										</label>
										<input
											id={`rag-base-url-${role}`}
											value={form.baseUrl}
											onChange={(event) =>
												updateForm(role, "baseUrl", event.target.value)
											}
											placeholder={m.rag_wb_config_base_url_placeholder()}
											className={`${wbInputClass} mt-1.5 text-xs`}
										/>
									</div>
									<div>
										<label
											htmlFor={`rag-model-${role}`}
											className="block text-[0.66rem] text-(--ink-soft)"
										>
											{m.rag_wb_config_model()}
										</label>
										<input
											id={`rag-model-${role}`}
											value={form.model}
											onChange={(event) =>
												updateForm(role, "model", event.target.value)
											}
											placeholder={m.rag_wb_config_model_placeholder()}
											className={`${wbInputClass} mt-1.5 text-xs`}
										/>
									</div>
									<div
										className={
											meta.temperature ? "md:col-span-1" : "md:col-span-2"
										}
									>
										<label
											htmlFor={`rag-api-key-${role}`}
											className="block text-[0.66rem] text-(--ink-soft)"
										>
											{m.rag_wb_config_api_key()}
										</label>
										<input
											id={`rag-api-key-${role}`}
											type="password"
											autoComplete="new-password"
											value={form.apiKey}
											onChange={(event) =>
												updateForm(role, "apiKey", event.target.value)
											}
											placeholder={apiKeyPlaceholder}
											className={`${wbInputClass} mt-1.5 text-xs`}
										/>
									</div>
									{meta.temperature && (
										<div>
											<label
												htmlFor={`rag-temperature-${role}`}
												className="block text-[0.66rem] text-(--ink-soft)"
											>
												{m.rag_wb_config_temperature()}
											</label>
											<input
												id={`rag-temperature-${role}`}
												type="number"
												min={0}
												max={2}
												step={0.1}
												value={form.temperature}
												onChange={(event) =>
													updateForm(role, "temperature", event.target.value)
												}
												placeholder="0.2"
												className={`${wbInputClass} mt-1.5 text-xs`}
											/>
										</div>
									)}
								</div>
								{result && (
									<p
										className={`mt-2 flex items-start gap-1.5 text-[0.68rem] leading-5 ${
											result.ok ? "text-(--ink)" : "text-(--sakura-deep)"
										}`}
									>
										{result.ok ? (
											<CheckCircle2
												size={13}
												className="mt-0.5 shrink-0"
												aria-hidden="true"
											/>
										) : (
											<AlertCircle
												size={13}
												className="mt-0.5 shrink-0"
												aria-hidden="true"
											/>
										)}
										<span>{result.message}</span>
									</p>
								)}
							</section>
						);
					})}
					<p className="text-[0.66rem] text-(--ink-soft)">
						{m.rag_wb_config_clear_role_hint()}
					</p>
				</section>

				<section className={`${wbCardClass} p-4`}>
					<div className="flex items-start gap-2.5">
						<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<Database size={17} aria-hidden="true" />
						</span>
						<div>
							<h3 className="display-title text-sm font-bold text-(--ink)">
								{m.rag_wb_config_storage_title()}
							</h3>
							<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
								{m.rag_wb_config_storage_desc()}
							</p>
						</div>
					</div>

					<div className="mt-4 grid gap-4 md:grid-cols-3">
						{(["data", "vector", "graph"] as const).map((kind) => {
							const isData = kind === "data";
							const isVector = kind === "vector";
							const configured = isData
								? storageView.dataStoreConfigured
								: isVector
									? storageView.vectorStoreConfigured
									: storageView.graphStoreConfigured;
							const host = isData
								? storageView.dataStoreHost
								: isVector
									? storageView.vectorStoreHost
									: storageView.graphStoreHost;
							const driver = isData
								? storageView.dataStoreDriver
								: isVector
									? storageView.vectorStoreDriver
									: storageView.graphStoreDriver;
							const value = isData
								? dataStoreUrl
								: isVector
									? vectorStoreUrl
									: graphStoreUrl;
							const cleared = isData
								? clearDataStore
								: isVector
									? clearVectorStore
									: clearGraphStore;
							const setValue = isData
								? setDataStoreUrl
								: isVector
									? setVectorStoreUrl
									: setGraphStoreUrl;
							const setCleared = isData
								? setClearDataStore
								: isVector
									? setClearVectorStore
									: setClearGraphStore;
							const result = storageResults[kind];
							return (
								<div key={kind}>
									<div className="flex items-center justify-between gap-2">
										<label
											htmlFor={`rag-storage-${kind}`}
											className="text-[0.68rem] font-medium text-(--ink)"
										>
											{isData
												? m.rag_wb_config_storage_data()
												: isVector
													? m.rag_wb_config_storage_vector()
													: m.rag_wb_config_storage_graph()}
										</label>
										<span className="font-mono text-[0.6rem] text-(--ink-soft)">
											{configured && host
												? `${host}${driver ? ` · ${driver}` : ""}`
												: m.rag_wb_config_storage_not_configured()}
										</span>
									</div>
									<input
										id={`rag-storage-${kind}`}
										value={value}
										disabled={cleared}
										onChange={(event) => setValue(event.target.value)}
										autoComplete="off"
										placeholder={
											configured && host
												? m.rag_wb_config_storage_placeholder_saved({
														host,
													})
												: isData
													? m.rag_wb_config_storage_placeholder_data()
													: isVector
														? m.rag_wb_config_storage_placeholder_vector()
														: m.rag_wb_config_storage_placeholder_graph()
										}
										className={`${wbInputClass} mt-1.5 text-xs`}
									/>
									{configured && (
										<label className="mt-2 flex items-center gap-1.5 text-[0.66rem] text-(--ink-soft)">
											<input
												type="checkbox"
												checked={cleared}
												onChange={(event) => {
													setCleared(event.target.checked);
													if (event.target.checked) setValue("");
												}}
											/>
											{m.rag_wb_config_storage_clear()}
										</label>
									)}
									<div className="mt-2 flex flex-wrap items-center gap-2">
										<button
											type="button"
											disabled={
												testingStorage !== null || (cleared && !value.trim())
											}
											className={wbGhostButtonClass}
											onClick={() => void testStorage(kind)}
										>
											{testingStorage === kind && (
												<Loader2
													className="animate-spin"
													size={12}
													aria-hidden="true"
												/>
											)}
											{testingStorage === kind
												? m.rag_wb_config_testing()
												: m.rag_wb_config_storage_test()}
										</button>
									</div>
									{result && (
										<p
											className={`mt-2 flex items-start gap-1.5 text-[0.68rem] leading-5 ${
												result.ok ? "text-(--ink)" : "text-(--sakura-deep)"
											}`}
										>
											{result.ok ? (
												<CheckCircle2
													size={13}
													className="mt-0.5 shrink-0"
													aria-hidden="true"
												/>
											) : (
												<AlertCircle
													size={13}
													className="mt-0.5 shrink-0"
													aria-hidden="true"
												/>
											)}
											<span>{result.message}</span>
										</p>
									)}
								</div>
							);
						})}
					</div>
					<p className="mt-3 text-[0.66rem] leading-5 text-(--ink-soft)">
						{storageView.note}
					</p>
					{storageMessage && (
						<p className="mt-2 flex items-center gap-1.5 text-xs text-(--ink)">
							<CheckCircle2
								size={13}
								aria-hidden="true"
								className="text-(--sakura)"
							/>
							{storageMessage}
						</p>
					)}
					{storageError && (
						<p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-(--sakura-deep)">
							<AlertCircle
								size={13}
								className="mt-0.5 shrink-0"
								aria-hidden="true"
							/>
							{storageError}
						</p>
					)}
					<div className="mt-3">
						<button
							type="button"
							disabled={savingStorage}
							className={wbPrimaryButtonClass}
							onClick={() => void saveStorage()}
						>
							{savingStorage ? (
								<Loader2
									className="animate-spin"
									size={13}
									aria-hidden="true"
								/>
							) : (
								<Save size={13} aria-hidden="true" />
							)}
							{savingStorage
								? m.rag_wb_config_saving()
								: m.rag_wb_config_storage_save()}
						</button>
					</div>
				</section>
			</div>
		</div>
	);
}
