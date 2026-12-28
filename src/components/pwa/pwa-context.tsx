import { WifiOff } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { useM } from "#/lib/locale";
import {
	type BeforeInstallPromptEvent,
	isIosDevice,
	isStandaloneDisplayMode,
	PWA_SW_PATH,
} from "./pwa-utils";

type PwaContextValue = {
	canInstall: boolean;
	installed: boolean;
	isIos: boolean;
	promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
};

const PwaContext = createContext<PwaContextValue | null>(null);

export function usePwa(): PwaContextValue {
	const context = useContext(PwaContext);
	if (!context) {
		throw new Error("usePwa must be used within PwaProvider");
	}
	return context;
}

function registerServiceWorker() {
	if (!import.meta.env.PROD) return;
	if (typeof window === "undefined") return;
	if (!("serviceWorker" in navigator)) return;

	const container = navigator.serviceWorker;
	const hadController = Boolean(container.controller);
	let reloaded = false;

	const onControllerChange = () => {
		if (!hadController || reloaded) return;
		reloaded = true;
		window.location.reload();
	};

	container.addEventListener("controllerchange", onControllerChange);

	void container
		.register(PWA_SW_PATH, { scope: "/", updateViaCache: "none" })
		.then((registration) => {
			const activateWaiting = () => {
				if (registration.waiting && container.controller) {
					registration.waiting.postMessage({ type: "SKIP_WAITING" });
				}
			};

			registration.addEventListener("updatefound", () => {
				const installing = registration.installing;
				if (!installing) return;
				installing.addEventListener("statechange", () => {
					if (installing.state === "installed") activateWaiting();
				});
			});

			activateWaiting();
		})
		.catch(() => {
			// 注册失败不影响站点核心功能
		});

	return () => {
		container.removeEventListener("controllerchange", onControllerChange);
	};
}

export function PwaProvider({ children }: { children: ReactNode }) {
	const m = useM();
	const [deferredPrompt, setDeferredPrompt] =
		useState<BeforeInstallPromptEvent | null>(null);
	const [installed, setInstalled] = useState(false);
	const [isIos, setIsIos] = useState(false);
	const [isOffline, setIsOffline] = useState(false);

	useEffect(() => {
		setInstalled(isStandaloneDisplayMode());
		setIsIos(isIosDevice(navigator.userAgent, navigator.maxTouchPoints));
		setIsOffline(!navigator.onLine);

		const onBeforeInstallPrompt = (event: Event) => {
			event.preventDefault();
			setDeferredPrompt(event as BeforeInstallPromptEvent);
		};
		const onInstalled = () => {
			setInstalled(true);
			setDeferredPrompt(null);
		};
		const onOnline = () => setIsOffline(false);
		const onOffline = () => setIsOffline(true);
		const mediaQuery = window.matchMedia("(display-mode: standalone)");
		const onDisplayModeChange = () => setInstalled(isStandaloneDisplayMode());

		window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
		window.addEventListener("appinstalled", onInstalled);
		window.addEventListener("online", onOnline);
		window.addEventListener("offline", onOffline);
		mediaQuery.addEventListener("change", onDisplayModeChange);

		return () => {
			window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
			window.removeEventListener("appinstalled", onInstalled);
			window.removeEventListener("online", onOnline);
			window.removeEventListener("offline", onOffline);
			mediaQuery.removeEventListener("change", onDisplayModeChange);
		};
	}, []);

	useEffect(() => registerServiceWorker(), []);

	const value = useMemo<PwaContextValue>(
		() => ({
			canInstall: deferredPrompt !== null && !installed,
			installed,
			isIos,
			promptInstall: async () => {
				if (!deferredPrompt) return "unavailable";
				await deferredPrompt.prompt();
				const choice = await deferredPrompt.userChoice;
				setDeferredPrompt(null);
				if (choice.outcome === "accepted") setInstalled(true);
				return choice.outcome;
			},
		}),
		[deferredPrompt, installed, isIos],
	);

	return (
		<PwaContext.Provider value={value}>
			{children}
			{isOffline && (
				<output className="island-shell fixed top-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs text-(--ink-soft) shadow-lg print:hidden">
					<WifiOff size={13} aria-hidden="true" />
					<span>{m.pwa_offline_banner()}</span>
				</output>
			)}
		</PwaContext.Provider>
	);
}
