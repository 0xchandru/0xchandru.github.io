import { IMAGE_OPTIMIZATION_PROFILES, type CompressionPreset } from '@portfolio/shared';

export interface PreparedMediaFile {
  preparedFile: File;
  declaredMime: string;
  originalBytes: number;
  finalBytes: number;
  savingsPercent: number;
  width: number | null;
  height: number | null;
  checksumSha256: string;
  previewUrl: string | null;
  usedOriginal: boolean;
  note: string;
}

async function computeSha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  url: string;
}> {
  const url = URL.createObjectURL(file);

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        url,
        draw: (ctx, w, h) => {
          ctx.drawImage(bitmap, 0, 0, w, h);
          bitmap.close();
        },
      };
    } catch {
      // Fallback to HTMLImageElement below if createImageBitmap rejects on specific codec/orientation
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        url,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to decode selected image'));
    };
    img.src = url;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((out) => resolve(out), mime, quality));
}

export async function prepareMediaForUpload(
  file: File,
  preset: CompressionPreset,
): Promise<PreparedMediaFile> {
  const isImage = file.type.startsWith('image/');
  const isAnimatedOrNonCanvas =
    !isImage || file.type === 'image/gif' || preset === 'original-preserve';

  if (isAnimatedOrNonCanvas) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime: file.type || 'application/octet-stream',
      originalBytes: file.size,
      finalBytes: file.size,
      savingsPercent: 0,
      width: null,
      height: null,
      checksumSha256,
      previewUrl: isImage ? URL.createObjectURL(file) : null,
      usedOriginal: true,
      note:
        file.type === 'image/gif'
          ? 'Animated GIF preserved without re-encoding'
          : 'Source file bytes preserved',
    };
  }

  const profile = IMAGE_OPTIMIZATION_PROFILES[preset];
  const decoded = await decodeImageSource(file);

  const maxLongEdge = profile.maxLongEdge ?? Math.max(decoded.width, decoded.height);
  const scale = Math.min(1, maxLongEdge / Math.max(decoded.width, decoded.height));
  const targetWidth = Math.max(1, Math.round(decoded.width * scale));
  const targetHeight = Math.max(1, Math.round(decoded.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime: file.type,
      originalBytes: file.size,
      finalBytes: file.size,
      savingsPercent: 0,
      width: decoded.width,
      height: decoded.height,
      checksumSha256,
      previewUrl: decoded.url,
      usedOriginal: true,
      note: '2D canvas unavailable; preserved original bytes',
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  decoded.draw(ctx, targetWidth, targetHeight);

  const baseQuality = profile.quality ?? 0.82;
  const primaryMime = profile.outputMime ?? 'image/webp';

  // Encode WebP (and step down quality gracefully for >380 KB raster photos to maximize R2 efficiency)
  let bestBlob = await encodeCanvas(canvas, primaryMime, baseQuality);
  if (bestBlob && bestBlob.size > 380 * 1024 && baseQuality > 0.72) {
    const compactBlob = await encodeCanvas(canvas, primaryMime, Math.max(0.7, baseQuality - 0.1));
    if (compactBlob && compactBlob.size < bestBlob.size) {
      bestBlob = compactBlob;
    }
  }

  // Test AVIF only for heavy assets if supported natively and significantly smaller
  if (bestBlob && bestBlob.size > 250 * 1024) {
    const avifCandidate = await encodeCanvas(
      canvas,
      'image/avif',
      Math.max(0.6, baseQuality - 0.14),
    );
    if (
      avifCandidate &&
      avifCandidate.type === 'image/avif' &&
      avifCandidate.size < bestBlob.size * 0.88
    ) {
      bestBlob = avifCandidate;
    }
  }

  // Never upload a larger re-encoded file than the source
  if (!bestBlob || bestBlob.size >= file.size) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime: file.type,
      originalBytes: file.size,
      finalBytes: file.size,
      savingsPercent: 0,
      width: decoded.width,
      height: decoded.height,
      checksumSha256,
      previewUrl: decoded.url,
      usedOriginal: true,
      note: 'Source file is already optimal; keeping original bytes',
    };
  }

  URL.revokeObjectURL(decoded.url);
  const chosenMime = bestBlob.type === 'image/avif' ? 'image/avif' : 'image/webp';
  const ext = chosenMime === 'image/avif' ? 'avif' : 'webp';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  const preparedFile = new File([bestBlob], `${baseName}.${ext}`, { type: chosenMime });
  const checksumSha256 = await computeSha256Hex(preparedFile);
  const savingsPercent = Math.max(
    0,
    Math.round(((file.size - preparedFile.size) / file.size) * 100),
  );

  return {
    preparedFile,
    declaredMime: chosenMime,
    originalBytes: file.size,
    finalBytes: preparedFile.size,
    savingsPercent,
    width: targetWidth,
    height: targetHeight,
    checksumSha256,
    previewUrl: URL.createObjectURL(preparedFile),
    usedOriginal: false,
    note: `Optimized to ${ext.toUpperCase()} (${targetWidth}x${targetHeight}, -${savingsPercent}%)`,
  };
}
