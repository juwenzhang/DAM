// 生成全站默认社交分享图 public/og.png（1200×630）
// 用法：node scripts/generate-og.mjs
import { readFileSync } from "node:fs";
import sharp from "sharp";

const OUT = "public/og.png";

function dataUri(path, mime) {
	const base64 = readFileSync(path).toString("base64");
	return `data:${mime};base64,${base64}`;
}

const bg1 = dataUri("public/bg1.jpg", "image/jpeg");
const bg2 = dataUri("public/bg2.jpg", "image/jpeg");
const avatar = dataUri("public/avatar.png", "image/jpeg");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1b1214"/>
      <stop offset="52%" stop-color="#2d1d21"/>
      <stop offset="100%" stop-color="#3b2629"/>
    </linearGradient>
    <radialGradient id="glowA" cx="12%" cy="8%" r="55%">
      <stop offset="0%" stop-color="#c4718d" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#c4718d" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="92%" cy="92%" r="50%">
      <stop offset="0%" stop-color="#dfae83" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#dfae83" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M48 0H0V48" fill="none" stroke="#e8b4c4" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
    <filter id="cardShadow" x="-30%" y="-30%" width="160%" height="180%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#120a0b" flood-opacity="0.48"/>
    </filter>
    <filter id="smallShadow" x="-40%" y="-40%" width="180%" height="200%">
      <feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#120a0b" flood-opacity="0.5"/>
    </filter>
    <clipPath id="mainClip"><rect x="8" y="8" width="444" height="327" rx="18"/></clipPath>
    <clipPath id="smallClip"><rect x="6" y="6" width="176" height="253" rx="14"/></clipPath>
    <clipPath id="avatarClip"><circle cx="1090" cy="492" r="39"/></clipPath>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glowA)"/>
  <rect width="1200" height="630" fill="url(#glowB)"/>
  <rect width="1200" height="630" fill="url(#grid)"/>

  <!-- 外框 + HUD 角标 -->
  <rect x="18" y="18" width="1164" height="594" rx="26" fill="none" stroke="#e8b4c4" stroke-opacity="0.2" stroke-width="1.5"/>
  <g stroke="#d192a8" stroke-width="2.5" fill="none" stroke-opacity="0.85">
    <path d="M42 62V42H62"/>
    <path d="M1158 568V588H1138"/>
  </g>

  <!-- 左侧文案 -->
  <rect x="80" y="104" width="56" height="4" rx="2" fill="#e8b4c4"/>
  <text x="80" y="154" font-family="PingFang SC, Noto Sans SC, sans-serif" font-size="21" font-weight="500" letter-spacing="6" fill="#d8b7b6">PERSONAL DEV HUB</text>

  <text x="72" y="322" font-family="Didot, Playfair Display, Noto Serif SC, Georgia, serif" font-size="168" font-weight="700" fill="#f3e7e3">DAM</text>

  <text x="80" y="398" font-family="PingFang SC, Noto Sans SC, sans-serif" font-size="46" font-weight="700" fill="#f3e7e3">luhanxin 的个人开发枢纽</text>
  <text x="80" y="452" font-family="PingFang SC, Noto Sans SC, sans-serif" font-size="22" font-weight="400" fill="#c9aeac">博客 · 作品集 · 工作与实习经历 · 技术时间线</text>

  <!-- 拼贴主视觉：bg1 横图 -->
  <g transform="translate(690 104) rotate(-1.5 230 171)">
    <rect x="0" y="0" width="460" height="343" rx="26" fill="#2a1c1f" fill-opacity="0.72" stroke="#e8b4c4" stroke-opacity="0.38" stroke-width="1.5" filter="url(#cardShadow)"/>
    <image href="${bg1}" x="8" y="8" width="444" height="327" preserveAspectRatio="xMidYMid slice" clip-path="url(#mainClip)"/>
    <rect x="8" y="8" width="444" height="327" rx="18" fill="none" stroke="#e8b4c4" stroke-opacity="0.28" stroke-width="1.2"/>
  </g>

  <!-- 拼贴副视觉：bg2 竖图 -->
  <g transform="translate(650 276) rotate(-4 94 132)">
    <rect x="0" y="0" width="188" height="265" rx="20" fill="#2a1c1f" fill-opacity="0.78" stroke="#e8b4c4" stroke-opacity="0.45" stroke-width="1.5" filter="url(#smallShadow)"/>
    <image href="${bg2}" x="6" y="6" width="176" height="253" preserveAspectRatio="xMidYMid slice" clip-path="url(#smallClip)"/>
    <rect x="6" y="6" width="176" height="253" rx="14" fill="none" stroke="#e8b4c4" stroke-opacity="0.3" stroke-width="1"/>
    <rect x="65" y="-9" width="58" height="16" rx="2" fill="#e8b4c4" fill-opacity="0.55" transform="rotate(-2 94 0)"/>
  </g>

  <!-- 头像徽章 -->
  <circle cx="1090" cy="492" r="46" fill="#2a1c1f" stroke="#e8b4c4" stroke-opacity="0.65" stroke-width="2" filter="url(#smallShadow)"/>
  <image href="${avatar}" x="1051" y="453" width="78" height="78" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>
  <circle cx="1090" cy="492" r="39" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="1"/>

  <!-- 底部信息 -->
  <line x1="80" y1="548" x2="1120" y2="548" stroke="#e8b4c4" stroke-opacity="0.24" stroke-width="1"/>
  <text x="80" y="592" font-family="IBM Plex Mono, SF Mono, Menlo, monospace" font-size="20" fill="#e8b4c4">juwenzhang / Node-01</text>
  <text x="1120" y="592" text-anchor="end" font-family="IBM Plex Mono, SF Mono, Menlo, monospace" font-size="18" letter-spacing="1" fill="#c9aeac">dam.luhanxin.com // TanStack Start</text>
</svg>`;

await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(OUT);
console.log(`generated ${OUT} (1200x630)`);
