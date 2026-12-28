export const PWA_MANIFEST_PATH = "/manifest.webmanifest";
export const PWA_SW_PATH = "/sw.js";

export interface BeforeInstallPromptEvent extends Event {
	readonly platforms: string[];
	readonly userChoice: Promise<{
		outcome: "accepted" | "dismissed";
		platform: string;
	}>;
	prompt(): Promise<void>;
}

export function isStandaloneDisplayMode(): boolean {
	if (typeof window === "undefined") return false;
	const standaloneNavigator = window.navigator as Navigator & {
		standalone?: boolean;
	};
	if (standaloneNavigator.standalone === true) return true;
	return window.matchMedia?.("(display-mode: standalone)").matches ?? false;
}

export function isIosDevice(userAgent: string, maxTouchPoints = 0): boolean {
	if (/iphone|ipad|ipod/i.test(userAgent)) return true;
	return /macintosh/i.test(userAgent) && maxTouchPoints > 1;
}
