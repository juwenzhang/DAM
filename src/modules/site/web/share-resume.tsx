import { useQuery } from "@tanstack/react-query";
import {
	Check,
	Copy,
	Download,
	Link2,
	Loader2,
	Printer,
	Share2,
} from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { type Messages, useLocale, useM } from "#/lib/locale";
import { absoluteUrl } from "#/lib/seo";
import { getGithubProfile } from "#/modules/github/web/profile.functions";
import { imagekitUrl } from "#/modules/media/domain/imagekit-paths";
import { useSiteContent } from "#/modules/site/web/profile-context";

interface ResumeCardData {
	kicker: string;
	name: string;
	handle: string;
	role: string;
	school: string;
	focus: string;
	stats: ReadonlyArray<{ label: string; value: string }>;
	github: string;
	email: string;
	avatarUrl: string;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
	return new Promise((resolve) => {
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.onload = () => resolve(image);
		image.onerror = () => resolve(null);
		image.src = src;
	});
}

function roundedRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	radius: number,
) {
	const r = Math.min(radius, width / 2, height / 2);
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + width, y, x + width, y + height, r);
	ctx.arcTo(x + width, y + height, x, y + height, r);
	ctx.arcTo(x, y + height, x, y, r);
	ctx.arcTo(x, y, x + width, y, r);
	ctx.closePath();
}

async function renderResumeCardImage(data: ResumeCardData): Promise<Blob> {
	const width = 1200;
	const height = 630;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("canvas unavailable");

	const background = ctx.createLinearGradient(0, 0, width, height);
	background.addColorStop(0, "#150d1c");
	background.addColorStop(0.55, "#271323");
	background.addColorStop(1, "#3d1d32");
	ctx.fillStyle = background;
	ctx.fillRect(0, 0, width, height);

	const glowA = ctx.createRadialGradient(1080, 20, 0, 1080, 20, 430);
	glowA.addColorStop(0, "rgba(246, 166, 198, 0.34)");
	glowA.addColorStop(1, "rgba(246, 166, 198, 0)");
	ctx.fillStyle = glowA;
	ctx.fillRect(0, 0, width, height);

	const glowB = ctx.createRadialGradient(70, 630, 0, 70, 630, 360);
	glowB.addColorStop(0, "rgba(190, 110, 160, 0.24)");
	glowB.addColorStop(1, "rgba(190, 110, 160, 0)");
	ctx.fillStyle = glowB;
	ctx.fillRect(0, 0, width, height);

	roundedRect(ctx, 22, 22, width - 44, height - 44, 28);
	ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
	ctx.lineWidth = 2;
	ctx.stroke();

	ctx.fillStyle = "#f2a9c4";
	ctx.font = '600 22px "PingFang SC", "Helvetica Neue", sans-serif';
	ctx.fillText(data.kicker, 64, 76);

	// 头像（ImageKit 跨域失败时回退到首字母圆形）
	const avatarSize = 132;
	const avatarX = 64;
	const avatarY = 112;
	const avatar = await loadImage(data.avatarUrl);
	ctx.save();
	ctx.beginPath();
	ctx.arc(
		avatarX + avatarSize / 2,
		avatarY + avatarSize / 2,
		avatarSize / 2,
		0,
		Math.PI * 2,
	);
	ctx.closePath();
	ctx.clip();
	if (avatar) {
		ctx.drawImage(avatar, avatarX, avatarY, avatarSize, avatarSize);
	} else {
		const avatarBg = ctx.createLinearGradient(
			avatarX,
			avatarY,
			avatarX + avatarSize,
			avatarY + avatarSize,
		);
		avatarBg.addColorStop(0, "#f3b4cd");
		avatarBg.addColorStop(1, "#b45d86");
		ctx.fillStyle = avatarBg;
		ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
		ctx.fillStyle = "#ffffff";
		ctx.font = '700 64px "PingFang SC", sans-serif';
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(
			data.name.slice(0, 1).toUpperCase(),
			avatarX + avatarSize / 2,
			avatarY + avatarSize / 2 + 4,
		);
		ctx.textAlign = "left";
		ctx.textBaseline = "alphabetic";
	}
	ctx.restore();
	ctx.strokeStyle = "rgba(246, 166, 198, 0.65)";
	ctx.lineWidth = 4;
	ctx.beginPath();
	ctx.arc(
		avatarX + avatarSize / 2,
		avatarY + avatarSize / 2,
		avatarSize / 2,
		0,
		Math.PI * 2,
	);
	ctx.stroke();

	const textX = 228;
	ctx.fillStyle = "#fff7fb";
	ctx.font = '700 64px "PingFang SC", "Helvetica Neue", sans-serif';
	ctx.fillText(data.name, textX, 176);
	ctx.fillStyle = "#f2a9c4";
	ctx.font = '500 26px "Helvetica Neue", sans-serif';
	ctx.fillText(`@${data.handle}`, textX, 218);

	ctx.fillStyle = "#fff7fb";
	ctx.font = '600 30px "PingFang SC", "Helvetica Neue", sans-serif';
	ctx.fillText(data.role, textX, 278);
	ctx.fillStyle = "rgba(255, 244, 250, 0.72)";
	ctx.font = '400 23px "PingFang SC", "Helvetica Neue", sans-serif';
	ctx.fillText(data.school, textX, 322);
	ctx.fillText(data.focus, textX, 358);

	ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(64, 392);
	ctx.lineTo(width - 64, 392);
	ctx.stroke();

	const boxWidth = 248;
	const boxHeight = 100;
	const boxGap = 24;
	const boxY = 420;
	data.stats.slice(0, 4).forEach((stat, index) => {
		const x = 64 + index * (boxWidth + boxGap);
		roundedRect(ctx, x, boxY, boxWidth, boxHeight, 16);
		ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
		ctx.fill();
		ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
		ctx.lineWidth = 1.5;
		ctx.stroke();
		ctx.fillStyle = "rgba(255, 244, 250, 0.58)";
		ctx.font = '500 18px "PingFang SC", "Helvetica Neue", sans-serif';
		ctx.fillText(stat.label, x + 20, boxY + 34);
		ctx.fillStyle = "#fff7fb";
		ctx.font = '700 38px "Helvetica Neue", sans-serif';
		ctx.fillText(stat.value, x + 20, boxY + 80);
	});

	ctx.fillStyle = "rgba(255, 244, 250, 0.62)";
	ctx.font = '400 21px "Helvetica Neue", sans-serif';
	ctx.fillText(data.github.replace(/^https?:\/\//, ""), 64, 572);
	ctx.textAlign = "right";
	ctx.fillText(data.email, width - 64, 572);
	ctx.textAlign = "left";

	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error("failed to export card"));
		}, "image/png");
	});
}

function buildShareText(
	m: Messages,
	locale: string,
	profile: { name: string; handle: string; github: string },
	data: {
		role: string;
		school: string;
		focus: string;
		stats: ResumeCardData["stats"];
	},
	url: string,
): string {
	const separator = locale === "en" ? " · " : " · ";
	const statsLine = data.stats
		.map((stat) => `${stat.label}: ${stat.value}`)
		.join(separator);
	return [
		`${profile.name} (@${profile.handle})`,
		data.role,
		`${data.school} · ${data.focus}`,
		statsLine,
		"",
		`${m.about_resume_badge()}: ${url}`,
		profile.github,
	].join("\n");
}

/**
 * 打印前确保站内图片与字体都已加载完成，避免 PDF 里出现空白图片区域。
 * 兼容用户通过浏览器菜单打印时懒加载图片尚未请求的情况。
 */
async function waitForResumeAssets() {
	if (typeof document === "undefined") return;
	const images = Array.from(document.images);
	await Promise.all(
		images.map(async (image) => {
			if (image.loading === "lazy") image.loading = "eager";
			if (image.complete && image.naturalWidth > 0) return;
			if (!image.getAttribute("src")) return;
			await Promise.race([
				new Promise<void>((resolve) => {
					const done = () => resolve();
					image.addEventListener("load", done, { once: true });
					image.addEventListener("error", done, { once: true });
				}),
				new Promise<void>((resolve) => {
					window.setTimeout(resolve, 3000);
				}),
			]);
		}),
	);
	if (document.fonts?.ready) {
		await Promise.race([
			document.fonts.ready,
			new Promise<void>((resolve) => {
				window.setTimeout(resolve, 2000);
			}),
		]);
	}
	await new Promise<void>((resolve) => {
		window.requestAnimationFrame(() => {
			window.requestAnimationFrame(() => resolve());
		});
	});
}

function getPageUrl(locale: string): string {
	if (typeof window !== "undefined") return window.location.href;
	return absoluteUrl(locale === "en" ? "/en/about" : "/about");
}

export function ShareResumeButton({ postCount }: { postCount: number }) {
	const m = useM();
	const locale = useLocale();
	const { profile, projects, experiences, about } = useSiteContent();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState<"card" | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const school = locale === "en" ? profile.schoolEn : profile.school;
	const focus = locale === "en" ? profile.focusEn : profile.focus;
	const githubProfileQuery = useQuery({
		queryKey: ["github", "profile"],
		queryFn: () => getGithubProfile(),
		staleTime: 1000 * 60 * 30,
		retry: 1,
	});
	const reposStat = githubProfileQuery.data
		? `${githubProfileQuery.data.publicRepos}`
		: about.reposValue || "—";
	const workCount = experiences.filter(
		(entry) => entry.category === "work",
	).length;
	const stats: ResumeCardData["stats"] = [
		{ label: m.about_stat_work(), value: `${workCount}` },
		{ label: m.about_stat_projects(), value: `${projects.length}` },
		{ label: m.about_stat_repos(), value: reposStat },
		{ label: m.about_stat_posts(), value: `${postCount}` },
	];
	const pagePath = locale === "en" ? "/en/about" : "/about";
	const displayUrl = absoluteUrl(pagePath).replace(/^https?:\/\//, "");
	const role =
		(locale === "en"
			? about.role.en || about.role.zh
			: about.role.zh || about.role.en) || m.about_role_value();
	const cardData: ResumeCardData = {
		kicker: m.about_resume_badge(),
		name: profile.name,
		handle: profile.handle,
		role,
		school,
		focus,
		stats,
		github: profile.github,
		email: profile.emails[0] ?? "",
		avatarUrl: imagekitUrl("dam-site/avatar.webp"),
	};

	async function handleCopy(text: string, successText: string) {
		try {
			await navigator.clipboard.writeText(text);
			setNotice(successText);
		} catch {
			setNotice(m.about_share_copy_failed());
		}
	}

	async function handleCopyLink() {
		await handleCopy(getPageUrl(locale), m.about_share_copied_link());
	}

	async function handleCopyText() {
		const url = getPageUrl(locale);
		await handleCopy(
			buildShareText(m, locale, profile, { role, school, focus, stats }, url),
			m.about_share_copied_text(),
		);
	}

	async function handleNativeShare() {
		const url = getPageUrl(locale);
		const text = buildShareText(
			m,
			locale,
			profile,
			{ role, school, focus, stats },
			url,
		);
		if (
			typeof navigator !== "undefined" &&
			typeof navigator.share === "function"
		) {
			try {
				await navigator.share({
					title: `${profile.name} · ${m.about_resume_badge()}`,
					text,
					url,
				});
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError")
					return;
				setNotice(m.about_share_native_failed());
			}
			return;
		}
		await handleCopy(url, m.about_share_native_unsupported());
	}

	async function handleDownloadCard() {
		setBusy("card");
		setNotice(null);
		try {
			const blob = await renderResumeCardImage(cardData);
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = `${profile.name}-resume-card.png`;
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			URL.revokeObjectURL(url);
			setNotice(m.about_share_card_saved());
		} catch {
			setNotice(m.about_share_card_error());
		} finally {
			setBusy(null);
		}
	}

	async function handleExportPdf() {
		setOpen(false);
		await new Promise<void>((resolve) => {
			window.setTimeout(resolve, 180);
		});
		await waitForResumeAssets();
		window.print();
	}

	return (
		<>
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="no-print"
				onClick={() => {
					setNotice(null);
					setOpen(true);
				}}
			>
				<Share2 size={14} aria-hidden="true" />
				{m.about_share_button()}
			</Button>

			<Dialog
				open={open}
				onOpenChange={(nextOpen) => {
					setOpen(nextOpen);
					if (!nextOpen) setNotice(null);
				}}
			>
				<DialogContent className="max-h-[90vh] w-[min(94vw,660px)] overflow-y-auto">
					<DialogTitle>{m.about_share_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.about_share_desc()}
					</DialogDescription>

					{/* 卡片式分享预览 */}
					<div className="relative mt-5 overflow-hidden rounded-2xl border border-white/12 bg-[linear-gradient(135deg,#150d1c_0%,#271323_55%,#3d1d32_100%)] p-5 text-white shadow-[0_18px_50px_-24px_rgba(0,0,0,0.65)] md:p-6">
						<div
							aria-hidden="true"
							className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(246,166,198,0.35),transparent_68%)]"
						/>
						<div className="relative">
							<p className="font-mono text-[0.64rem] tracking-[0.2em] text-[#f2a9c4] uppercase">
								{m.about_resume_badge()}
							</p>
							<div className="mt-4 flex items-center gap-4">
								<img
									src={cardData.avatarUrl}
									alt=""
									className="h-16 w-16 rounded-full border-2 border-[#f2a9c4]/65 object-cover"
								/>
								<div className="min-w-0">
									<p className="display-title text-2xl font-bold text-white">
										{profile.name}
									</p>
									<p className="font-mono text-xs text-[#f2a9c4]">
										@{profile.handle}
									</p>
								</div>
							</div>
							<p className="mt-4 text-sm font-semibold text-white">{role}</p>
							<p className="mt-1 text-xs leading-6 text-white/65">
								{school}
								<span className="mx-1.5 text-white/30">·</span>
								{focus}
							</p>
							<dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
								{stats.map((stat) => (
									<div
										key={stat.label}
										className="rounded-xl border border-white/12 bg-white/6 px-3 py-2.5"
									>
										<dt className="truncate font-mono text-[0.6rem] tracking-[0.08em] text-white/55 uppercase">
											{stat.label}
										</dt>
										<dd className="mt-1 font-mono text-xl font-bold text-white">
											{stat.value}
										</dd>
									</div>
								))}
							</dl>
							<p className="mt-4 font-mono text-[0.66rem] text-white/50">
								{displayUrl}
							</p>
						</div>
					</div>

					<div className="mt-5 grid grid-cols-2 gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void handleCopyLink()}
						>
							<Link2 aria-hidden="true" />
							{m.about_share_copy_link()}
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void handleCopyText()}
						>
							<Copy aria-hidden="true" />
							{m.about_share_copy_text()}
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={busy === "card"}
							onClick={() => void handleDownloadCard()}
						>
							{busy === "card" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Download aria-hidden="true" />
							)}
							{m.about_share_download_card()}
						</Button>
						<Button
							type="button"
							size="sm"
							onClick={() => void handleNativeShare()}
						>
							<Share2 aria-hidden="true" />
							{m.about_share_native()}
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="col-span-2"
							onClick={() => {
								void handleExportPdf();
							}}
						>
							<Printer aria-hidden="true" />
							{m.about_share_pdf()}
						</Button>
					</div>

					<p
						aria-live="polite"
						className="mt-3 min-h-5 text-xs text-(--sakura)"
					>
						{notice && (
							<span className="inline-flex items-center gap-1.5">
								<Check size={12} aria-hidden="true" />
								{notice}
							</span>
						)}
					</p>
				</DialogContent>
			</Dialog>
		</>
	);
}
