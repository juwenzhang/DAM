import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { usePwa } from "./pwa-context";

export function PwaInstallButton() {
	const m = useM();
	const { canInstall, installed, isIos, promptInstall } = usePwa();
	const [iosDialogOpen, setIosDialogOpen] = useState(false);

	if (installed || (!canInstall && !isIos)) return null;

	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				aria-label={m.pwa_install_button()}
				title={m.pwa_install_button()}
				className="text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				onClick={() => {
					if (canInstall) {
						void promptInstall();
					} else {
						setIosDialogOpen(true);
					}
				}}
			>
				<Download size={15} aria-hidden="true" />
			</Button>
			<Dialog open={iosDialogOpen} onOpenChange={setIosDialogOpen}>
				<DialogContent>
					<DialogTitle>{m.pwa_install_ios_title()}</DialogTitle>
					<DialogDescription>{m.pwa_install_ios_desc()}</DialogDescription>
					<ol className="mt-4 space-y-3 text-sm text-(--ink)">
						<li className="flex items-start gap-2.5">
							<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] text-(--sakura)">
								1
							</span>
							<span>{m.pwa_install_ios_step_share()}</span>
						</li>
						<li className="flex items-start gap-2.5">
							<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] text-(--sakura)">
								2
							</span>
							<span>{m.pwa_install_ios_step_add()}</span>
						</li>
					</ol>
				</DialogContent>
			</Dialog>
		</>
	);
}
