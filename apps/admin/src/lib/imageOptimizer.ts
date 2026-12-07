import { IMAGE_OPTIMIZATION_PROFILES, type CompressionPreset } from '@portfolio/shared';
import type { WorkerOptimizeRequest, WorkerOptimizeResponse } from './mediaOptimizer.worker.js';

export interface PreparedMediaFile {
  preparedFile: File;
  declaredMime: string;
  originalBytes: number;
  finalBytes: number;
  savingsPercent: number;
  width: number | null;
  height: number | null;
  durationSeconds?: number | null;
  posterFile?: File | null;
  posterChecksumSha256?: string | null;
  checksumSha256: string;
  previewUrl: string | null;
  usedOriginal: boolean;
  note: string;
}

const SKIP_COMPRESSION_MIME = new Set([
  'image/svg+xml',
  'image/gif',
  'application/pdf',
  'video/mp4',
  'video/webm',
]);

let sharedWorker: Worker | null = null;
const pendingWorkerJobs = new Map<
  string,
  {
    resolve: (res: WorkerOptimizeResponse) => void;
    reject: (err: Error) => void;
  }
>();

function getMediaOptimizerWorker(): Worker | null {
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    return null;
  }
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./mediaOptimizer.worker.ts', import.meta.url), {
      type: 'module',
    });
    sharedWorker.onmessage = (event: MessageEvent<WorkerOptimizeResponse>) => {
      const msg = event.data;
      const entry = pendingWorkerJobs.get(msg.id);
      if (!entry) return;
      pendingWorkerJobs.delete(msg.id);
      if (msg.cancelled) {
        entry.reject(new DOMException('Media optimization aborted', 'AbortError'));
        return;
      }
      if (!msg.ok) {
        entry.reject(new Error(msg.error || 'Worker image optimization failed'));
        return;
      }
      entry.resolve(msg);
    };
    sharedWorker.onerror = () => {
      for (const [id, entry] of pendingWorkerJobs.entries()) {
        pendingWorkerJobs.delete(id);
        entry.reject(new Error('Media optimizer worker crashed'));
      }
      sharedWorker?.terminate();
      sharedWorker = null;
    };
  }
  return sharedWorker;
}

export async function computeSha256Hex(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function replaceExtension(filename: string, ext: string): string {
  const clean = filename.replace(/\.[^/.]+$/, '');
  return `${clean || 'asset'}.${ext}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image in browser canvas'));
    img.src = src;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

async function optimizeImageWithWorker(
  file: File,
  profile: (typeof IMAGE_OPTIMIZATION_PROFILES)[CompressionPreset],
  signal?: AbortSignal,
): Promise<PreparedMediaFile | null> {
  const worker = getMediaOptimizerWorker();
  if (!worker) return null;

  const jobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const rawBuffer = await file.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException('Media optimization aborted', 'AbortError');
  }

  const response = await new Promise<WorkerOptimizeResponse>((resolve, reject) => {
    const onAbort = () => {
      worker.postMessage({ type: 'abort', id: jobId });
      pendingWorkerJobs.delete(jobId);
      reject(new DOMException('Media optimization aborted', 'AbortError'));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    pendingWorkerJobs.set(jobId, {
      resolve: (res) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      reject: (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    });

    const req: WorkerOptimizeRequest = {
      type: 'optimize-image',
      id: jobId,
      fileBuffer: rawBuffer,
      fileName: file.name,
      fileType: file.type,
      originalBytes: file.size,
      maxWidth: profile.maxLongEdge ?? 0,
      quality: profile.quality ?? 0.85,
      preferredMime: profile.outputMime ?? 'image/webp',
    };
    worker.postMessage(req, [rawBuffer]);
  });

  if (!response.outputBuffer || !response.checksumSha256) {
    return null;
  }

  const outputMime = response.outputMime || file.type || 'image/webp';
  const preparedFile = response.usedOriginal
    ? new File([response.outputBuffer], response.outputName || file.name, {
        type: outputMime,
        lastModified: file.lastModified,
      })
    : new File([response.outputBuffer], response.outputName || file.name, {
        type: outputMime,
        lastModified: Date.now(),
      });

  const finalBytes = preparedFile.size;
  const savingsPercent =
    file.size > 0 ? Math.max(0, Math.round((1 - finalBytes / file.size) * 100)) : 0;

  return {
    preparedFile,
    declaredMime: outputMime,
    originalBytes: file.size,
    finalBytes,
    savingsPercent,
    width: response.width ?? null,
    height: response.height ?? null,
    checksumSha256: response.checksumSha256,
    previewUrl: URL.createObjectURL(preparedFile),
    usedOriginal: Boolean(response.usedOriginal),
    note: response.note || 'Worker optimized image.',
  };
}

export async function extractVideoMetadataAndPoster(file: File): Promise<{
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  posterFile: File | null;
  posterChecksumSha256: string | null;
}> {
  if (typeof document === 'undefined') {
    return {
      width: null,
      height: null,
      durationSeconds: null,
      posterFile: null,
      posterChecksumSha256: null,
    };
  }

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout')), 6000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unsupported video preview codec'));
      };
    });

    const width = video.videoWidth || null;
    const height = video.videoHeight || null;
    const durationSeconds =
      Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : null;

    let posterFile: File | null = null;
    let posterChecksumSha256: string | null = null;

    if (width && height) {
      try {
        await new Promise<void>((resolve) => {
          const seekTimeout = window.setTimeout(() => resolve(), 2500);
          video.onseeked = () => {
            window.clearTimeout(seekTimeout);
            resolve();
          };
          video.currentTime =
            Number.isFinite(video.duration) && video.duration > 0
              ? Math.min(1, video.duration * 0.2)
              : 0;
        });

        const maxPosterWidth = 1280;
        const scale = width > maxPosterWidth ? maxPosterWidth / width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const posterBlob = await canvasToBlob(canvas, 'image/webp', 0.8);
          if (posterBlob && posterBlob.size > 0) {
            posterFile = new File([posterBlob], replaceExtension(file.name, 'poster.webp'), {
              type: 'image/webp',
              lastModified: Date.now(),
            });
            posterChecksumSha256 = await computeSha256Hex(posterFile);
          }
        }
      } catch {
        // Ignore poster frame failure; video upload proceeds normally
      }
    }

    return {
      width,
      height,
      durationSeconds,
      posterFile,
      posterChecksumSha256,
    };
  } catch {
    return {
      width: null,
      height: null,
      durationSeconds: null,
      posterFile: null,
      posterChecksumSha256: null,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareMediaForUpload(
  file: File,
  preset: CompressionPreset,
  options?: { signal?: AbortSignal },
): Promise<PreparedMediaFile> {
  if (options?.signal?.aborted) {
    throw new DOMException('Media preparation aborted', 'AbortError');
  }

  const profile = IMAGE_OPTIMIZATION_PROFILES[preset];
  const declaredMime = file.type || 'application/octet-stream';
  const originalBytes = file.size;

  if (declaredMime.startsWith('video/')) {
    const videoMeta = await extractVideoMetadataAndPoster(file);
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime,
      originalBytes,
      finalBytes: originalBytes,
      savingsPercent: 0,
      width: videoMeta.width,
      height: videoMeta.height,
      durationSeconds: videoMeta.durationSeconds,
      posterFile: videoMeta.posterFile,
      posterChecksumSha256: videoMeta.posterChecksumSha256,
      checksumSha256,
      previewUrl: videoMeta.posterFile ? URL.createObjectURL(videoMeta.posterFile) : null,
      usedOriginal: true,
      note: videoMeta.posterFile
        ? `Video metadata & poster extracted (${videoMeta.width ?? '?'}x${videoMeta.height ?? '?'}).`
        : 'Video prepared for direct multipart/PUT streaming.',
    };
  }

  if (
    SKIP_COMPRESSION_MIME.has(declaredMime) ||
    !declaredMime.startsWith('image/') ||
    profile.outputMime === null ||
    profile.maxLongEdge === null ||
    profile.quality === null
  ) {
    const checksumSha256 = await computeSha256Hex(file);
    return {
      preparedFile: file,
      declaredMime,
      originalBytes,
      finalBytes: originalBytes,
      savingsPercent: 0,
      width: null,
      height: null,
      checksumSha256,
      previewUrl: declaredMime.startsWith('image/') ? URL.createObjectURL(file) : null,
      usedOriginal: true,
      note:
        profile.outputMime === null
          ? 'Original preset selected; preserved source bytes.'
          : 'Passthrough format preserved without client transcoding.',
    };
  }

  // Prefer off-thread Web Worker compression to keep 60fps UI responsiveness
  try {
    const workerPrepared = await optimizeImageWithWorker(file, profile, options?.signal);
    if (workerPrepared) {
      return workerPrepared;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Fall back safely to main-thread canvas when Worker/OffscreenCanvas is unavailable
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const origW = img.naturalWidth || 0;
    const origH = img.naturalHeight || 0;
    const maxEdge = profile.maxLongEdge;
    const longest = Math.max(origW, origH);
    const scale = maxEdge !== null && maxEdge > 0 && longest > maxEdge ? maxEdge / longest : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const checksumSha256 = await computeSha256Hex(file);
      return {
        preparedFile: file,
        declaredMime,
        originalBytes,
        finalBytes: originalBytes,
        savingsPercent: 0,
        width: origW || null,
        height: origH || null,
        checksumSha256,
        previewUrl: URL.createObjectURL(file),
        usedOriginal: true,
        note: 'Canvas 2D context unavailable; uploaded original.',
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const targetMime = profile.outputMime ?? 'image/webp';
    const quality = profile.quality ?? 0.84;
    let encodedBlob = await canvasToBlob(canvas, targetMime, quality);
    if (!encodedBlob || encodedBlob.type !== targetMime) {
      encodedBlob = await canvasToBlob(canvas, 'image/webp', quality);
    }

    if (!encodedBlob || (encodedBlob.size >= originalBytes && targetW === origW)) {
      const checksumSha256 = await computeSha256Hex(file);
      return {
        preparedFile: file,
        declaredMime,
        originalBytes,
        finalBytes: originalBytes,
        savingsPercent: 0,
        width: origW || null,
        height: origH || null,
        checksumSha256,
        previewUrl: URL.createObjectURL(file),
        usedOriginal: true,
        note: 'Original image already optimal; kept source asset.',
      };
    }

    const outExt = encodedBlob.type === 'image/avif' ? 'avif' : 'webp';
    const preparedFile = new File([encodedBlob], replaceExtension(file.name, outExt), {
      type: encodedBlob.type,
      lastModified: Date.now(),
    });
    const checksumSha256 = await computeSha256Hex(preparedFile);
    const finalBytes = preparedFile.size;
    const savingsPercent = Math.max(0, Math.round((1 - finalBytes / originalBytes) * 100));

    return {
      preparedFile,
      declaredMime: preparedFile.type,
      originalBytes,
      finalBytes,
      savingsPercent,
      width: targetW,
      height: targetH,
      checksumSha256,
      previewUrl: URL.createObjectURL(preparedFile),
      usedOriginal: false,
      note: `Optimized to ${outExt.toUpperCase()} (${savingsPercent}% smaller).`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
