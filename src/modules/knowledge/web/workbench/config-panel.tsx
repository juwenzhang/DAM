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
	detectModelProviderId,
	findModelProviderPreset,
	MODEL_PROVIDER_CUSTOM_ID,
	MODEL_PROVIDER_PRESETS,
	modelsForProviderRole,
} from "./model-providers";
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

type ConfigSectionStatus = "ok" | "missing" | "idle";

interface ConfigNavGroup {
	key: string;
	label: string;
	items: Array<{
		key: string;
		label: string;
		status: ConfigSectionStatus;
	}>;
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

const STORAGE_KINDS = ["data", "vector", "graph"] as const;

export function ConfigPanel({
	workspace,
	onConfigChanged,
}: {
	workspace: RagWorkspaceSummary;
	onConfigChanged: (view: RagWorkspaceConfigView) => void;
}) {
	const m = useM();
	const [activeKey, setActiveKey] = useState<string>("model:chat");
	const [forms, setForms] = useState<Record<RagModelRole, ModelFormState>>(() =>
		initialForms(workspace.config),
	);
	const [providerByRole, setProviderByRole] = useState<
		Record<RagModelRole, string>
	>(() => {
		const selection = {} as Record<RagModelRole, string>;
		for (const role of RAG_MODEL_ROLES) {
			selection[role] = detectModelProviderId(
				workspace.config.models[role]?.baseUrl ?? "",
			);
		}
		return selection;
	});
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

	const storageView = workspace.config.storage;

	const storageMeta: Record<
		RagStorageKind,
		{
			shortLabel: string;
			label: string;
			placeholder: string;
			configured: boolean;
			host: string | null;
			driver: string | null;
		}
	> = {
		data: {
			shortLabel: m.rag_wb_config_storage_data_short(),
			label: m.rag_wb_config_storage_data(),
			placeholder:
				storageView.dataStoreConfigured && storageView.dataStoreHost
					? m.rag_wb_config_storage_placeholder_saved({
							host: storageView.dataStoreHost,
						})
					: m.rag_wb_config_storage_placeholder_data(),
			configured: storageView.dataStoreConfigured,
			host: storageView.dataStoreHost,
			driver: storageView.dataStoreDriver,
		},
		vector: {
			shortLabel: m.rag_wb_config_storage_vector_short(),
			label: m.rag_wb_config_storage_vector(),
			placeholder:
				storageView.vectorStoreConfigured && storageView.vectorStoreHost
					? m.rag_wb_config_storage_placeholder_saved({
							host: storageView.vectorStoreHost,
						})
					: m.rag_wb_config_storage_placeholder_vector(),
			configured: storageView.vectorStoreConfigured,
			host: storageView.vectorStoreHost,
			driver: storageView.vectorStoreDriver,
		},
		graph: {
			shortLabel: m.rag_wb_config_storage_graph_short(),
			label: m.rag_wb_config_storage_graph(),
			placeholder:
				storageView.graphStoreConfigured && storageView.graphStoreHost
					? m.rag_wb_config_storage_placeholder_saved({
							host: storageView.graphStoreHost,
						})
					: m.rag_wb_config_storage_placeholder_graph(),
			configured: storageView.graphStoreConfigured,
			host: storageView.graphStoreHost,
			driver: storageView.graphStoreDriver,
		},
	};

	const navGroups: ConfigNavGroup[] = [
		{
			key: "models",
			label: m.rag_wb_config_models(),
			items: RAG_MODEL_ROLES.map((role) => {
				const configured = workspace.config.models[role]?.configured ?? false;
				return {
					key: `model:${role}`,
					label: roleMeta[role].label,
					status: configured
						? "ok"
						: roleMeta[role].required
							? "missing"
							: "idle",
				};
			}),
		},
		{
			key: "storage",
			label: m.rag_wb_config_storage_title(),
			items: STORAGE_KINDS.map((kind) => ({
				key: `storage:${kind}`,
				label: storageMeta[kind].shortLabel,
				status: storageMeta[kind].configured ? "ok" : "idle",
			})),
		},
	];

	const activeModelRole = activeKey.startsWith("model:")
		? (activeKey.slice("model:".length) as RagModelRole)
		: null;
	const activeStorageKind = activeKey.startsWith("storage:")
		? (activeKey.slice("storage:".length) as RagStorageKind)
		: null;

	const updateForm = (
		role: RagModelRole,
		field: keyof ModelFormState,
		value: string,
	) => {
		setForms((previous) => ({
			...previous,
			[role]: { ...previous[role], [field]: value },
		}));
		if (field === "baseUrl") {
			setProviderByRole((previous) => ({
				...previous,
				[role]: detectModelProviderId(value),
			}));
		}
	};

	const selectProvider = (role: RagModelRole, providerId: string) => {
		setProviderByRole((previous) => ({ ...previous, [role]: providerId }));
		if (providerId === MODEL_PROVIDER_CUSTOM_ID) return;
		const preset = findModelProviderPreset(providerId);
		if (!preset) return;
		const suggestions = modelsForProviderRole(preset, role);
		setForms((previous) => ({
			...previous,
			[role]: {
				...previous[role],
				baseUrl: preset.baseUrl,
				model: suggestions[0] ?? "",
			},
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

	const storageValueFor = (kind: RagStorageKind): string =>
		kind === "data"
			? dataStoreUrl
			: kind === "vector"
				? vectorStoreUrl
				: graphStoreUrl;
	const storageClearedFor = (kind: RagStorageKind): boolean =>
		kind === "data"
			? clearDataStore
			: kind === "vector"
				? clearVectorStore
				: clearGraphStore;
	const setStorageValueFor = (kind: RagStorageKind, value: string) => {
		if (kind === "data") setDataStoreUrl(value);
		else if (kind === "vector") setVectorStoreUrl(value);
		else setGraphStoreUrl(value);
	};
	const setStorageClearedFor = (kind: RagStorageKind, value: boolean) => {
		if (kind === "data") setClearDataStore(value);
		else if (kind === "vector") setClearVectorStore(value);
		else setClearGraphStore(value);
	};

	const testStorage = async (kind: RagStorageKind) => {
		if (testingStorage) return;
		const url = storageValueFor(kind).trim();
		const cleared = storageClearedFor(kind);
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

	const statusDotClass = (status: ConfigSectionStatus): string =>
		status === "ok"
			? "bg-(--sakura)"
			: status === "missing"
				? "bg-(--sakura-deep)"
				: "bg-(--chip-line)";

	return (
		<div className="flex h-full min-h-0">
			<aside className="flex w-52 shrink-0 flex-col overflow-y-auto border-r border-(--chip-line) bg-(--chip-bg)/40 p-3 md:w-60 md:p-4">
				<p className="px-2 text-[0.6rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)">
					{m.rag_wb_config_nav_title()}
				</p>
				<nav
					className="mt-2 space-y-4"
					aria-label={m.rag_wb_config_nav_title()}
				>
					{navGroups.map((group) => (
						<div key={group.key}>
							<p className="px-2 text-[0.62rem] font-medium text-(--ink-soft)">
								{group.label}
							</p>
							<ul className="mt-1 space-y-0.5">
								{group.items.map((item) => {
									const active = activeKey === item.key;
									return (
										<li key={item.key}>
											<button
												type="button"
												aria-current={active ? "page" : undefined}
												onClick={() => setActiveKey(item.key)}
												className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
													active
														? "bg-(--sakura)/15 font-medium text-(--ink)"
														: "text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--ink)"
												}`}
											>
												<span
													aria-hidden="true"
													className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass(item.status)}`}
												/>
												<span className="min-w-0 flex-1 truncate">
													{item.label}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						</div>
					))}
				</nav>
			</aside>

			<div className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
				<div className="mx-auto max-w-3xl space-y-4">
					<header>
						<h2 className="display-title text-xl font-bold text-(--ink)">
							{m.rag_wb_config_title()}
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							{m.rag_wb_config_desc()}
						</p>
					</header>

					{activeModelRole &&
						(() => {
							const role = activeModelRole;
							const meta = roleMeta[role];
							const view = workspace.config.models[role];
							const form = forms[role];
							const result = roleResults[role];
							const providerId = providerByRole[role];
							const providerPreset = findModelProviderPreset(providerId);
							const modelSuggestions = providerPreset
								? modelsForProviderRole(providerPreset, role)
								: [];
							const apiKeyPlaceholder = view?.hasApiKey
								? view.apiKeyHint
									? m.rag_wb_config_api_key_placeholder_saved({
											hint: view.apiKeyHint,
										})
									: m.rag_wb_config_api_key_placeholder_platform()
								: m.rag_wb_config_api_key_placeholder();
							return (
								<section className={`${wbCardClass} p-4`}>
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
									<div className="mt-3">
										<label
											htmlFor={`rag-provider-${role}`}
											className="block text-[0.66rem] text-(--ink-soft)"
										>
											{m.rag_wb_config_provider()}
										</label>
										<select
											id={`rag-provider-${role}`}
											value={providerId}
											onChange={(event) =>
												selectProvider(role, event.target.value)
											}
											className={`${wbInputClass} mt-1.5 text-xs`}
										>
											{MODEL_PROVIDER_PRESETS.map((preset) => (
												<option key={preset.id} value={preset.id}>
													{preset.label}
												</option>
											))}
											<option value={MODEL_PROVIDER_CUSTOM_ID}>
												{m.rag_wb_config_provider_custom()}
											</option>
										</select>
										<p className="mt-1 text-[0.62rem] leading-4 text-(--ink-soft)">
											{m.rag_wb_config_provider_hint()}
										</p>
										{providerId === "deepseek" && role === "embedding" ? (
											<p className="mt-1 text-[0.62rem] leading-4 text-(--sakura-deep)">
												{m.rag_wb_config_provider_deepseek_embedding()}
											</p>
										) : providerId === "anthropic" && role === "embedding" ? (
											<p className="mt-1 text-[0.62rem] leading-4 text-(--sakura-deep)">
												{m.rag_wb_config_provider_anthropic_embedding()}
											</p>
										) : providerPreset && modelSuggestions.length === 0 ? (
											<p className="mt-1 text-[0.62rem] leading-4 text-(--sakura-deep)">
												{m.rag_wb_config_provider_no_suggestion()}
											</p>
										) : null}
										{providerId === "ollama" && (
											<p className="mt-1 text-[0.62rem] leading-4 text-(--ink-soft)">
												{m.rag_wb_config_provider_ollama_hint()}
											</p>
										)}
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
											{modelSuggestions.length > 0 && (
												<div className="mt-1.5 flex flex-wrap items-center gap-1">
													<span className="text-[0.6rem] text-(--ink-soft)">
														{m.rag_wb_config_model_suggestions()}
													</span>
													{modelSuggestions.map((modelName) => (
														<button
															key={modelName}
															type="button"
															onClick={() =>
																updateForm(role, "model", modelName)
															}
															className={`rounded-full border px-1.5 py-0.5 font-mono text-[0.58rem] transition ${
																form.model === modelName
																	? "border-(--sakura)/50 bg-(--sakura)/15 text-(--ink)"
																	: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft) hover:text-(--ink)"
															}`}
														>
															{modelName}
														</button>
													))}
												</div>
											)}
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
									<div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-(--chip-line) pt-3">
										<p className="text-[0.66rem] leading-5 text-(--ink-soft)">
											{m.rag_wb_config_clear_role_hint()}
										</p>
										<button
											type="button"
											disabled={savingConfig}
											className={wbPrimaryButtonClass}
											onClick={() => void saveConfig()}
										>
											{savingConfig ? (
												<Loader2
													className="animate-spin"
													size={13}
													aria-hidden="true"
												/>
											) : (
												<Save size={13} aria-hidden="true" />
											)}
											{savingConfig
												? m.rag_wb_config_saving()
												: m.rag_wb_config_save()}
										</button>
									</div>
									{configMessage && (
										<p className="mt-2 flex items-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs text-(--ink)">
											<CheckCircle2
												size={13}
												aria-hidden="true"
												className="text-(--sakura)"
											/>
											{configMessage}
										</p>
									)}
									{configError && (
										<p className="mt-2 flex items-start gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs leading-5 text-(--sakura-deep)">
											<AlertCircle
												size={13}
												className="mt-0.5 shrink-0"
												aria-hidden="true"
											/>
											{configError}
										</p>
									)}
								</section>
							);
						})()}

					{activeStorageKind &&
						(() => {
							const kind = activeStorageKind;
							const meta = storageMeta[kind];
							const value = storageValueFor(kind);
							const cleared = storageClearedFor(kind);
							const result = storageResults[kind];
							return (
								<section className={`${wbCardClass} p-4`}>
									<div className="flex items-start gap-2.5">
										<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
											<Database size={17} aria-hidden="true" />
										</span>
										<div className="min-w-0">
											<h3 className="display-title text-sm font-bold text-(--ink)">
												{meta.label}
											</h3>
											<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
												{meta.configured && meta.host
													? `${meta.host}${meta.driver ? ` · ${meta.driver}` : ""}`
													: m.rag_wb_config_storage_not_configured()}
											</p>
										</div>
									</div>
									<div className="mt-4">
										<label
											htmlFor={`rag-storage-${kind}`}
											className="block text-[0.66rem] text-(--ink-soft)"
										>
											{m.rag_wb_config_storage_title()}
										</label>
										<input
											id={`rag-storage-${kind}`}
											value={value}
											disabled={cleared}
											onChange={(event) =>
												setStorageValueFor(kind, event.target.value)
											}
											autoComplete="off"
											placeholder={meta.placeholder}
											className={`${wbInputClass} mt-1.5 text-xs`}
										/>
										{meta.configured && (
											<label className="mt-2 flex items-center gap-1.5 text-[0.66rem] text-(--ink-soft)">
												<input
													type="checkbox"
													checked={cleared}
													onChange={(event) => {
														setStorageClearedFor(kind, event.target.checked);
														if (event.target.checked) {
															setStorageValueFor(kind, "");
														}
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
									<div className="mt-4 border-t border-(--chip-line) pt-3">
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
							);
						})()}
				</div>
			</div>
		</div>
	);
}
