# 06 — Media Optimization Pipeline (Resize + Compress) & Cloudflare R2 Architecture

> All media optimization runs **in the browser inside `apps/portfolio-admin` before upload**, ensuring zero heavy server CPU bills, fast mobile previews, crisp pixel-matched images, and immutable CDN delivery via Cloudflare R2.

---

## 1. Browser Image Resize + Compression Engine

Never store bloated `3840x2160` (`4MB`) raw screenshots for a `640px` card! Implement both **pixel dimension downscaling** AND **lossy WebP/AVIF encoding** cleanly before requesting an R2 presigned URL (see [`starters/media-compressor.ts`](./starters/media-compressor.ts)).

### Preset Target Profiles (Selectable in Upload Dropzone / Modal)
| Preset | Max Longest Edge / Width | Format | Target Quality | Use Case |
| :--- | :--- | :--- | :--- | :--- |
| **`project-cover`** *(Default)* | `1280px` | `image/webp` | `0.84` | Featured project covers, architecture diagrams |
| **`gallery-hd`** | `1600px` | `image/webp` | `0.85` | Lightbox case-study full-screen screenshots |
| **`card-thumb`** | `640px` | `image/webp` | `0.80` | Compact thumbnails, preview tiles |
| **`avatar-square`** | `512px` | `image/webp` | `0.85` | Profile/author avatars |
| **`original-lossless`** | Unchanged | Keep original | `1.0` | Diagrams with ultra-fine text or SVG icons |

### Technical Guardrails for the Compressor
1. **No Upscaling:** If source width `<= targetMaxWidth`, keep original pixel dimensions (never upscale blurry small screenshots!).
2. **High-Quality Downsampling:** Set `ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';` when drawing onto HTML5 Canvas (or multi-step `createImageBitmap` resizing for ultra-sharp UI screenshots/code text).
3. **Animated GIF / SVG Bypass:** Never run `<canvas>` compression on `.svg` or animated `.gif` / animated `.webp` (would destroy vector clarity or freeze animation); allow optional toggle or auto-bypass.
4. **Live Before/After Preview Card:** Show exact `Original: 2400x1350 (2.84 MB)` -> `Optimized: 1280x720 WebP (118 KB · -95.8%)` right before upload, with ability to toggle `"Skip Resize"` if crisp zoom detail is needed.
5. **Size Regression Guard:** If the compressed WebP output somehow exceeds original byte size (rare on tiny pre-optimized PNGs), automatically keep the smaller file!

---

## 2. Browser Video Optimization Pipeline

For uploading short (`10s–45s`) project UI walkthroughs / screen recordings (`portfolio-admin`):
- **Target Specs:** Max `1280x720` (720p) or `1920x1080` (if explicit HD selected), stripped audio track option (mute UI demo videos cleanly so file sizes drop 30–50%!), `H.264 MP4` or `VP9 WebM`.
- **Implementation Strategy:**
  - Load `@ffmpeg/ffmpeg` (`ffmpeg.wasm` single-thread / multi-thread worker with COOP/COEP fallback) lazily **only when the user drops a video > 5MB or clicks "Compress Video"** (so initial Admin bundle stays ultra-fast!).
  - Display deterministic progress bar (`0% -> 100%` + elapsed ETA + Cancel button).
  - **Automatic Poster Frame Extraction:** Capture frame at `0.5s` -> run through the WebP image compressor (`card-thumb`) -> upload both `.mp4` + `-poster.webp` cleanly so `<video poster="...">` renders instantly on `/` and `/projects/[slug]`.

---

## 3. Cloudflare R2 Direct Upload & Media Library UX Rules

1. **Direct Presigned PUT Flow (Zero API Bandwidth Bottleneck):**
   - Admin clicks Upload -> Frontend compresses image/video -> Calls `POST /api/admin/media/presign` with `{ filename, mimeType, sizeBytes, width, height, category }` -> API validates MIME/size, generates clean timestamped object key (`projects/2026/secops-console-dashboard-179600.webp`), returns `{ uploadUrl, publicUrl, key }` -> Browser `PUT`s directly to R2 with `Cache-Control: public, max-age=31536000, immutable` -> Calls `POST /api/admin/media` to persist asset metadata in Supabase `media_assets` table -> Returns `{ asset }` (frontend checks `res?.asset` safely!).
2. **Instant Download Loader UX (Critical Bug Prevention):**
   - Clicking **Download** on any item in `MediaLibraryPage` or `MediaPickerModal` MUST **synchronously set `downloadingId = asset.id`** on the first microtask before `await fetch(...)`:
     - Button shows spinning loader icon + `"Downloading..."` and `disabled={downloadingId === asset.id}`.
     - Wrap `fetch(asset.public_url)` -> `res.blob()` -> temporary ObjectURL `<a download>` inside `try / finally` so `downloadingId` always resets cleanly even on network failure, with inline error toast if blocked.
3. **CORS Policy on R2 Bucket:**
   Configure R2 CORS rules to allow `GET, HEAD, PUT` from `https://admin.chandraprakash.me` and `http://localhost:5173` (and `GET, HEAD` from `https://chandraprakash.me` + `http://localhost:3000`).
