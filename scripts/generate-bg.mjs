// 生成全系统背景图：把真实猫 / 狗照片合成为一张宽幅氛围壁纸
// 用法：node scripts/generate-bg.mjs
import sharp from "sharp";

const W = 1920;
const H = 1080;
const OUT = "public/bg.jpg";

/** 径向 alpha 遮罩：中心不透明、边缘淡出到透明，消除矩形边界 */
function maskSvg(w, h, strength = 1) {
	return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
<defs>
  <radialGradient id="m" cx="50%" cy="50%" r="62%">
    <stop offset="0" stop-color="#ffffff" stop-opacity="${strength}"/>
    <stop offset="0.5" stop-color="#ffffff" stop-opacity="${(strength * 0.82).toFixed(2)}"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="100%" height="100%" fill="url(#m)"/>
</svg>`;
}

/** 处理一张照片：缩放 + 模糊 + 降饱和 + 径向淡出 */
async function petLayer(file, width, { blur, saturation, brightness, alpha }) {
	const resized = await sharp(file)
		.resize({ width })
		.blur(blur)
		.modulate({ saturation, brightness })
		.toBuffer();
	const meta = await sharp(resized).metadata();
	const mask = await sharp(
		Buffer.from(maskSvg(meta.width, meta.height, alpha)),
	)
		.png()
		.toBuffer();
	return sharp(resized)
		.composite([{ input: mask, blend: "dest-in" }])
		.png()
		.toBuffer();
}

// 1) 底图：深空暖茶渐变 + 樱粉/琥珀光晕 + 星点
const stars = Array.from({ length: 46 }, () => {
	const x = (Math.random() * W).toFixed(0);
	const y = (Math.random() * H).toFixed(0);
	const r = (Math.random() * 1.4 + 0.3).toFixed(2);
	const o = (Math.random() * 0.35 + 0.08).toFixed(2);
	const c = Math.random() > 0.5 ? "#e8b4c4" : "#ffffff";
	return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${o}" />`;
}).join("");

const baseSvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2a1e20"/>
    <stop offset="0.5" stop-color="#221819"/>
    <stop offset="1" stop-color="#191112"/>
  </linearGradient>
  <radialGradient id="a" cx="12%" cy="8%" r="72%">
    <stop offset="0" stop-color="#e8b4c4" stop-opacity="0.22"/>
    <stop offset="1" stop-color="#e8b4c4" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="b" cx="90%" cy="10%" r="66%">
    <stop offset="0" stop-color="#dfae83" stop-opacity="0.18"/>
    <stop offset="1" stop-color="#dfae83" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="c" cx="50%" cy="112%" r="72%">
    <stop offset="0" stop-color="#e8b4c4" stop-opacity="0.14"/>
    <stop offset="1" stop-color="#e8b4c4" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<rect width="100%" height="100%" fill="url(#a)"/>
<rect width="100%" height="100%" fill="url(#b)"/>
<rect width="100%" height="100%" fill="url(#c)"/>
${stars}
</svg>`;

const base = await sharp(Buffer.from(baseSvg)).png().toBuffer();

// 2) 猫（右侧，偏大）
const catW = 1280;
const cat = await petLayer("public/cat.jpg", catW, {
	blur: 24,
	saturation: 0.55,
	brightness: 0.95,
	alpha: 1,
});
const catMeta = await sharp(cat).metadata();
const catLeft = W - catW + 140;
const catTop = -Math.round((catMeta.height - H) / 2) - 20;

// 3) 萨摩耶（左下）
const dogW = 760;
const dog = await petLayer("public/dog.jpg", dogW, {
	blur: 20,
	saturation: 0.6,
	brightness: 1,
	alpha: 0.9,
});
const dogMeta = await sharp(dog).metadata();
const dogLeft = -120;
const dogTop = H - dogMeta.height + 90;

// 4) 暗角 + 轻微压暗，保证文字可读
const vignetteSvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs>
  <radialGradient id="v" cx="50%" cy="45%" r="78%">
    <stop offset="0" stop-color="#000000" stop-opacity="0"/>
    <stop offset="0.68" stop-color="#000000" stop-opacity="0.16"/>
    <stop offset="1" stop-color="#000000" stop-opacity="0.6"/>
  </radialGradient>
</defs>
<rect width="100%" height="100%" fill="url(#v)"/>
</svg>`;
const vignette = await sharp(Buffer.from(vignetteSvg)).png().toBuffer();

await sharp(base)
	.composite([
		{ input: cat, left: catLeft, top: catTop, blend: "screen" },
		{ input: dog, left: dogLeft, top: dogTop, blend: "screen" },
		{ input: vignette, left: 0, top: 0 },
	])
	.jpeg({ quality: 86, mozjpeg: true })
	.toFile(OUT);

console.log(`generated ${OUT} (${W}x${H})`);