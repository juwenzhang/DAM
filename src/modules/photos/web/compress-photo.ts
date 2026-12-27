const PHOTO_MAX_EDGE = 2200;
const MAX_DATA_URL_LENGTH = 2_400_000;
const QUALITY_STEPS = [0.86, 0.74, 0.62];
const SHRINK_ROUNDS = 4;

interface ImageSource {
	drawable: CanvasImageSource;
	width: number;
	height: number;
	cleanup: () => void;
}

async function loadImageSource(file: File): Promise<ImageSource> {
	if (typeof createImageBitmap === "function") {
		try {
			const bitmap = await createImageBitmap(file, {
				imageOrientation: "from-image",
			});
			return {
				drawable: bitmap,
				width: bitmap.width,
				height: bitmap.height,
				cleanup: () => bitmap.close(),
			};
		} catch {
			// Fallback to the HTMLImageElement path below.
		}
	}
	const url = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.decoding = "async";
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve();
			image.onerror = () => reject(new Error("无法读取图片"));
			image.src = url;
		});
		return {
			drawable: image,
			width: image.naturalWidth,
			height: image.naturalHeight,
			cleanup: () => URL.revokeObjectURL(url),
		};
	} catch (error) {
		URL.revokeObjectURL(url);
		throw error;
	}
}

function encodeCanvas(canvas: HTMLCanvasElement, quality: number): string {
	const webp = canvas.toDataURL("image/webp", quality);
	if (webp.startsWith("data:image/webp")) return webp;
	return canvas.toDataURL("image/jpeg", quality);
}

/** 浏览器端缩放 + 去 EXIF 压缩，保证请求体远低于 Vercel 4.5MB 上限 */
export async function compressPhotoToDataUrl(file: File): Promise<string> {
	const source = await loadImageSource(file);
	try {
		if (source.width <= 0 || source.height <= 0) {
			throw new Error("无法读取图片尺寸");
		}
		let maxEdge = PHOTO_MAX_EDGE;
		let latest = "";
		for (let round = 0; round < SHRINK_ROUNDS; round += 1) {
			const scale = Math.min(
				1,
				maxEdge / Math.max(source.width, source.height),
			);
			const width = Math.max(1, Math.round(source.width * scale));
			const height = Math.max(1, Math.round(source.height * scale));
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			const context = canvas.getContext("2d");
			if (!context) throw new Error("无法处理图片");
			context.imageSmoothingEnabled = true;
			context.imageSmoothingQuality = "high";
			context.drawImage(source.drawable, 0, 0, width, height);
			for (const quality of QUALITY_STEPS) {
				latest = encodeCanvas(canvas, quality);
				if (latest.length <= MAX_DATA_URL_LENGTH) return latest;
			}
			maxEdge = Math.max(640, Math.round(maxEdge * 0.78));
		}
		return latest;
	} finally {
		source.cleanup();
	}
}
