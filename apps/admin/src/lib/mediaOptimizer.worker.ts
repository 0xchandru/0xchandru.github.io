/// <reference lib="webworker" />

export interface WorkerOptimizeRequest {
  type: 'optimize-image';
  id: string;
  fileBuffer: ArrayBuffer;
  fileName: string;
  fileType: string;
  originalBytes: number;
  maxWidth: number;
  quality: number;
  preferredMime: 'image/webp' | 'image/avif';
}

export interface WorkerAbortRequest {
  type: 'abort';
  id: string;
}

export interface WorkerOptimizeResponse {
  id: string;
  ok: boolean;
  cancelled?: boolean;
  error?: string;
  usedOriginal?: boolean;
  note?: string;
  outputBuffer?: ArrayBuffer;
  outputMime?: string;
  outputName?: string;
  width?: number | null;
  height?: number | null;
  checksumSha256?: string;
}

const abortedIds = new Set<string>();

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function replaceExtension(filename: string, ext: string): string {
  const clean = filename.replace(/\.[^/.]+$/, '');
  return `${clean || 'asset'}.${ext}`;
}

self.onmessage = async (event: MessageEvent<WorkerOptimizeRequest | WorkerAbortRequest>) => {
  const payload = event.data;
  if (payload.type === 'abort') {
    abortedIds.add(payload.id);
    return;
  }

  const { id, fileBuffer, fileName, fileType, originalBytes, maxWidth, quality, preferredMime } =
    payload;

  try {
    if (abortedIds.has(id)) {
      abortedIds.delete(id);
      self.postMessage({ id, ok: false, cancelled: true } satisfies WorkerOptimizeResponse);
      return;
    }

    const inputBlob = new Blob([fileBuffer], { type: fileType || 'application/octet-stream' });
    const bitmap = await createImageBitmap(inputBlob);
    try {
      const origW = bitmap.width || 0;
      const origH = bitmap.height || 0;
      const scale = origW > maxWidth && maxWidth > 0 ? maxWidth / origW : 1;
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = new OffscreenCanvas(targetW, targetH);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const hash = await sha256Hex(fileBuffer);
        self.postMessage(
          {
            id,
            ok: true,
            usedOriginal: true,
            note: 'OffscreenCanvas context unavailable; uploaded original.',
            outputBuffer: fileBuffer,
            outputMime: fileType,
            outputName: fileName,
            width: origW || null,
            height: origH || null,
            checksumSha256: hash,
          } satisfies WorkerOptimizeResponse,
          [fileBuffer],
        );
        return;
      }

      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      if (abortedIds.has(id)) {
        abortedIds.delete(id);
        self.postMessage({ id, ok: false, cancelled: true } satisfies WorkerOptimizeResponse);
        return;
      }

      const tryEncode = async (mime: string): Promise<Blob | null> => {
        try {
          const blob = await canvas.convertToBlob({ type: mime, quality });
          if (blob.type === mime && blob.size > 0) return blob;
          return null;
        } catch {
          return null;
        }
      };

      const encoded =
        (await tryEncode(preferredMime)) ||
        (preferredMime !== 'image/webp' ? await tryEncode('image/webp') : null);

      if (abortedIds.has(id)) {
        abortedIds.delete(id);
        self.postMessage({ id, ok: false, cancelled: true } satisfies WorkerOptimizeResponse);
        return;
      }

      if (!encoded || (encoded.size >= originalBytes && targetW === origW)) {
        const hash = await sha256Hex(fileBuffer);
        self.postMessage(
          {
            id,
            ok: true,
            usedOriginal: true,
            note: !encoded
              ? 'Browser worker encoder unsupported; kept original.'
              : 'Original already optimal.',
            outputBuffer: fileBuffer,
            outputMime: fileType,
            outputName: fileName,
            width: origW || null,
            height: origH || null,
            checksumSha256: hash,
          } satisfies WorkerOptimizeResponse,
          [fileBuffer],
        );
        return;
      }

      const outBuffer = await encoded.arrayBuffer();
      const outExt = encoded.type === 'image/avif' ? 'avif' : 'webp';
      const outHash = await sha256Hex(outBuffer);
      self.postMessage(
        {
          id,
          ok: true,
          usedOriginal: false,
          note: `Worker encoded ${outExt.toUpperCase()} (${Math.max(0, Math.round((1 - outBuffer.byteLength / originalBytes) * 100))}% smaller)`,
          outputBuffer: outBuffer,
          outputMime: encoded.type,
          outputName: replaceExtension(fileName, outExt),
          width: targetW,
          height: targetH,
          checksumSha256: outHash,
        } satisfies WorkerOptimizeResponse,
        [outBuffer],
      );
    } finally {
      bitmap.close();
    }
  } catch (err) {
    abortedIds.delete(id);
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker image compression failed',
    } satisfies WorkerOptimizeResponse);
  }
};
