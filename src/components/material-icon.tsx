import { cn } from "#/lib/utils";

/** 直接引用 public/material-icons 下的 Material Icon Theme 图标 */
export function MaterialIcon({
	name,
	size = 20,
	className,
	alt = "",
}: {
	name: string;
	size?: number;
	className?: string;
	alt?: string;
}) {
	return (
		<img
			src={`/material-icons/${encodeURIComponent(name)}.svg`}
			alt={alt}
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			aria-hidden={alt ? undefined : true}
			className={cn("shrink-0", className)}
		/>
	);
}
