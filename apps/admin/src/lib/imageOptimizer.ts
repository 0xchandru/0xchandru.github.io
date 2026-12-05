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

async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number; img: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Unable to decode selected image'));
    };
    img.src = url;
  });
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
  const { width, height, img, url } = await readImageDimensions(file);

  const maxLongEdge = profile.maxLongEdge ?? Math.max(width, height);
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime: file.type,
      originalBytes: file.size,
      finalBytes: file.size,
      savingsPercent: 0,
      width,
      height,
      checksumSha256,
      previewUrl: url,
      usedOriginal: true,
      note: '2D canvas unavailable; preserved original bytes',
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const targetMime = profile.outputMime ?? 'image/webp';
  const quality = profile.quality ?? 0.84;

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((out) => resolve(out), targetMime, quality),
  );

  // If compressed result is larger than original, keep original file (per 05-MEDIA-PIPELINE-AND-R2.md)
  if (!blob || blob.size >= file.size) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime: file.type,
      originalBytes: file.size,
      finalBytes: file.size,
      savingsPercent: 0,
      width,
      height,
      checksumSha256,
      previewUrl: url,
      usedOriginal: true,
      note: 'Original file was smaller than optimized WebP; keeping smaller source',
    };
  }

  URL.revokeObjectURL(url);
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  const preparedFile = new File([blob], `${baseName}.webp`, { type: targetMime });
  const checksumSha256 = await computeSha256Hex(preparedFile);
  const savingsPercent = Math.max(
    0,
    Math.round(((file.size - preparedFile.size) / file.size) * 100),
  );

  return {
    preparedFile,
    declaredMime: targetMime,
    originalBytes: file.size,
    finalBytes: preparedFile.size,
    savingsPercent,
    width: targetWidth,
    height: targetHeight,
    checksumSha256,
    previewUrl: URL.createObjectURL(preparedFile),
    usedOriginal: false,
    note: `Optimized to WebP (${targetWidth}x${targetHeight}, -${savingsPercent}%)`,
  };
}
