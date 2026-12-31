# Media preparation v1
A private, no-network, browser-independent Node/Sharp runner (Sharp 0.35.6, fflate
0.8.4 installed for the native runner). This is not a Cloudflare Workers-native
renderer; Workers Free's 10 ms CPU limit and lack of native libvips makes that
unreliable. Do not expose this adapter publicly or add paid services. There is
no persistent network server or scheduler integration in this slice.

Input: a batch of 1–20 owner-authorized uploaded JPEG, PNG or WebP photographs
(12 MiB each, total input 80 MiB, 24 megapixels per input, output cap 100 MiB).
No arbitrary remote URL fetch, no credentials or third-party account access.
Animated files, unsupported formats, detected provenance markers and AI/unknown
origin files are held unchanged. Source files are never overwritten.

Example job.json:
```json
{
  "rightsConfirmed": true,
  "files": [
    {
      "name": "event.jpg",
      "origin": "camera",
      "presets": ["instagram-square", "instagram-portrait", "story-vertical"],
      "format": "jpeg",
      "fit": "contain"
    }
  ]
}
```
Presets: instagram-square 1080×1080, instagram-portrait 1080×1350,
story-vertical 1080×1920, landscape 1920×1080, facebook-link 1200×630.
JPEG/PNG/WebP. Default full-frame contain; manual crop requires explicit
confirmation that all watermarks, disclosures and attribution remain visible,
plus optional normalized focal {x,y}. All exports require visual review.

CLI:
```
node media-preparation/cli.mjs job.json ./photos ./new-export-directory
```
Creates originals (byte-identical, SHA-256 validated), prepared variants and
manifest.json. Refuses to overwrite a prior folder. Do not publish the manifest
or original file metadata: original images may contain private GPS, identities,
and timestamps. Metadata retention is intentional.

API: the native-Node-only createMediaPreparationHandler({token}) accepts a
Web Request, POST /v1/prepare with Bearer token (32+ characters), multipart job
(JSON string) plus files (one File per declared name). Returns ZIP, including
manifest and original/derivative bytes. One job concurrently; no network or
third-party fetch. It is not deployed. A trusted private runner can host it
after explicit deployment/authorization. The worker-neutral plan.mjs can be
imported directly by a scheduler for validation and preset summaries.

Manifest: each source has original SHA/size/format, origin and disposition.
Derivatives include their own SHA, dimensions, format, fit/focal, metadata
presence, publicationApproved:false, requiresVisualReview:true. No scheduler
may take this as authorization to publish. Keep pending jobs private, review
all content and consent, consider metadata privacy before any authorized
publication, fulfill the platform's proper AI labels, and register only actual
public approved image URLs after approval. No AI provenance is recreated or
stripped. Raw marker scan is intentionally conservative and NOT a reliable
AI-origin detector. Never mislabel an uncertain image as a camera photograph.
Known AI, unknown source and C2PA-like data are simply held original-only.

If future online transformation is approved, Cloudflare Images remote
transformations support 5,000 unique transformations/month on Free plan;
confirm current quota/plan, no paid mode, and enabled Preserve Content
Credentials before use. Use metadata=keep (not available in Images binding),
and validate output credentials/metadata. No private source may be exposed to
a public transformation URL; origin auth/caching requires a separate design.
No provider configuration was changed.

Official docs:
https://developers.cloudflare.com/images/pricing/
https://developers.cloudflare.com/images/optimization/features/#metadata
https://developers.cloudflare.com/images/optimization/preserve-content-credentials/
https://developers.cloudflare.com/workers/platform/pricing/
https://sharp.pixelplumbing.com/api-output/

Tests: node check-media.mjs; node check-media-http.mjs. Synthetic local
images only. Both passed. No real images sent to external systems.
