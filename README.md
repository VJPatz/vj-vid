<h1 align="center">vj-vid</h1>

<p align="center">
  <strong>Sketch a shot, inspect the frames, and create a short motion study in your browser.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Application licence MIT" src="https://img.shields.io/badge/code-MIT-ff9578"></a>
  <img alt="Inference runs on your device" src="https://img.shields.io/badge/inference-on%20your%20device-176b43">
  <img alt="SD-Turbo and RIFE" src="https://img.shields.io/badge/models-SD--Turbo%20%2B%20RIFE-35343e">
</p>

<p align="center">
  <a href="#what-it-does">Features</a> &nbsp;|&nbsp;
  <a href="#design">Design</a> &nbsp;|&nbsp;
  <a href="#midpoint-evaluation">Evaluation</a> &nbsp;|&nbsp;
  <a href="#run-locally">Run locally</a>
</p>

<!-- Add your published YouTube video here when available.
<p align="center"><a href="https://youtu.be/VIDEO_ID"><img alt="Watch the vj-vid walkthrough" src="https://img.youtube.com/vi/VIDEO_ID/maxresdefault.jpg" width="820"></a></p>
-->

![The Pages demo showing five illustrated keyframes and a full-size preview](docs/studio.png)

vj-vid helps explore a visual idea before committing to a finished shot. Generate a concept frame, develop a few related poses, and inspect the result before rendering a clip. It suits rough storyboards, visual pitches and experiments with generative imaging.

SD-Turbo generates the images. RIFE fills the gaps between them. Inference runs on your computer, and prompts and source images stay in the tab.

## What it does

- **Generate a still.** Turn a prompt into a 512 × 512 image with SD-Turbo in the local research build.
- **Develop a shot.** Keep the opening frame and generate four related frames, with an optional final prompt.
- **Review before rendering.** Inspect each frame at full size, save a PNG, or keep the first frame and try another variation.
- **Export a motion study.** Render a two-second sequence at 12 fps using RIFE between adjacent frames.
- **Connect two images.** Preview a midpoint and export a 1–3 second interpolation or dissolve.

| Build | Available workflow |
| --- | --- |
| Local research | Prompt → still → five keyframes → clip, plus image transitions |
| GitHub Pages | Five illustrated sample frames → clip, plus image transitions |

The public sample is illustrated. Prompt generation is available locally because the pinned SD-Turbo weights carry non-commercial research and hosting restrictions.

## Design

```mermaid
flowchart TD
  A[Local prompt] --> B[Text encoder]
  B --> C[Single-step UNet]
  C --> D[VAE decoder]
  D --> E[Review opening still]
  E --> F[Reuse latent, embedding and noise]
  G[Optional final prompt] --> F
  F --> H[Four related SD-Turbo predictions]
  H --> I[Review five frames]
  J[Pages illustrations] --> I
  I --> K[RIFE between adjacent frames]
  I --> P[PNG]
  L[Two user images] --> M[Square crop and midpoint review]
  M --> N[RIFE or dissolve]
  M --> P
  K --> O[WebCodecs to MP4 or WebM]
  N --> O
```

| Decision | Implementation and trade-off |
| --- | --- |
| Preserve the opening | [Generation](src/engine/still.js) retains the first pixels, text embedding, latent and noise seed in the tab. A second prompt triggers another text encoding. Otherwise the embedding is reused. |
| Limit drift | [Sampling](src/engine/motion.js) rotates the initial Gaussian noise toward a second sample over 0.34 radians. Each latent gets a 23% contribution from the opening latent, tapering to zero for a directed ending. These are heuristic defaults. |
| Preserve reviewed frames | [Scheduling](src/engine/transition.js) assigns the five sources to indices 0, 6, 12, 17 and 23. RIFE predicts 19 intermediate frames directly from neighboring sources. Lossy encoding can change pixels. |
| Bound working memory | A [worker](src/engine/pipeline.js) runs one job at a time and terminates on completion, cancellation or timeout. Model sessions run sequentially. The [encoder](src/engine/video.js) accepts one frame at a time. The compressed clip remains in memory. |
| Choose a transition | For two images, review the midpoint before full export. The app blocks identical pairs and suggests a dissolve for likely exposure changes. Large displacements and occlusions can cause RIFE artifacts. |

## Built with

| Component | Role |
| --- | --- |
| SD-Turbo | Single-step image generation |
| RIFE 4.9 | Interpolation between source frames |
| ONNX Runtime Web | WebGPU and WASM inference |
| Web Workers | Job isolation and cancellation |
| OPFS and Cache Storage | Persistent model storage where supported |
| WebCodecs and Mediabunny | Frame encoding and MP4/WebM output |
| JavaScript, Vite and CSS | Application and static deployment |

## Midpoint evaluation

Run `npm run dev`, open `/eval.html` on that server and select **Run evaluation**. The [harness](test/evaluate.js) supplies only the endpoints to inference. It compares each prediction to a separately rendered reference at 50% using whole-frame RGB mean absolute error in 8-bit levels. Lower is better.

| Synthetic case at 256 px | RIFE | Dissolve |
| --- | ---: | ---: |
| Balloon moves 8 px horizontally | 0.520 | 1.339 |
| Balloon moves 28 px | 0.823 | 2.167 |
| Balloon moves 95 px | 2.365 | 3.771 |
| Brightness change only | 4.058 | 0.252 |

Measured in headless Chromium with ONNX Runtime Web 1.17.1 on single-thread WASM. The first run used a local copy of the pinned model. These four cases share one illustrated background, which lowers whole-frame error. The test covers midpoint reconstruction only. It cannot establish real-world accuracy or smoothness across a clip. The harness reports per-job elapsed time including model preparation.

## What it needs

| Workflow | Model download | Browser requirement |
| --- | --- | --- |
| SD-Turbo with compact text encoder | About 2.10 GB | WebGPU in a browser worker |
| SD-Turbo with original text encoder | About 2.51 GB | WebGPU in a browser worker |
| RIFE interpolation | 21.5 MB | WebGPU or slower WASM fallback |
| Dissolve | None | Canvas and WebCodecs for export |

Allow roughly 20 MB more for runtime and tokenizer assets. Use current Chrome or Edge with hardware acceleration on HTTPS or localhost. Export requires H.264, VP9 or VP8 encoding through WebCodecs.

Weights download on demand and are cached when storage is available. Settings lists cached files and retained pixel buffers. Five square 512 px RGBA frames occupy 5 MiB before canvas, model and encoding overhead. Live GPU memory is unavailable through the app. WebGPU support and a 4–6 GB GPU do not guarantee enough free memory. The UNet alone needs a contiguous 1.73 GB weight buffer.

## Privacy and storage

- Prompts, source images and results stay in tab memory. Save your work before closing or reloading.
- Local model requests go to Hugging Face. The Pages build serves RIFE from the site itself. Hosts see connection metadata such as IP address and requested assets.
- Model revisions are pinned and verified before inference, including cache reads. Cached weights still take time to read and prepare.
- Settings can clear the model cache. Browsers may also evict cached files.

More in [Security and privacy](SECURITY.md).

## Limits

- SD-Turbo predicts individual images. Correlated noise and latent blending encourage continuity, but motion, identity and anatomy can drift.
- RIFE can distort large displacements, occlusions and unrelated shots. A midpoint preview helps assess a two-image transition.
- Generation and model loading can exhaust available memory. Cancelling terminates the worker, while model sessions run sequentially to limit overlap.
- Full SD-Turbo inference on a physical 4–6 GB GPU remains unverified for this release.

## Run locally

Install Node.js 22 or 24, then run from the project folder

```bash
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Choose **Generate still**, inspect the result, then **Develop shot**. Use **Keep first frame** to retry the variation or **Render with RIFE** to export.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local research studio |
| `npm run verify` | Module checks and unit tests |
| `npm run build` | Build the local research version |
| `npm run build:pages` | Build the public demo and stage verified RIFE weights |
| `npm run preview` | Serve the last build locally |

**Deploy your own** — Place the project contents at the repository root, including `.github/`. Set **Settings → Pages → Source** to **GitHub Actions**, then push to `main`. The [workflow](.github/workflows/deploy.yml) verifies and builds before deployment. Both build commands write to `dist/`.

## Licence

Application code is [MIT](LICENSE). Models and libraries retain their own terms, listed in [Notices](public/NOTICE.txt). The pinned SD-Turbo weights use the [Stability AI Non-Commercial Research Community licence](public/licenses/SD-Turbo.txt), including production and hosting restrictions. RIFE uses MIT.

Built by Vijay P
