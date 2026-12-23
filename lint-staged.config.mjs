export default {
	"*.{js,jsx,ts,tsx,json,jsonc,css}":
		"biome check --write --no-errors-on-unmatched",
	"*.{md,mdx}": ["prettier --write", "cspell --no-progress --no-summary"],
};
