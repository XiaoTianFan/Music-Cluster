# Music Cluster

Music Cluster has two interactive studios for exploring music information retrieval. The launch page contains a local tempo demo, links to both studios and a captioned film.

| Route | Purpose |
|---|---|
| `/` | Launch page. Try the 25-track demo at `/#demo`, choose a studio at `/#studios` or play the film at `/#film`. |
| `/cluster` | Default clustering workspace. Select features, process, reduce and step through K-means. |
| `/ann` | Neural Network Studio. The existing URL and setup storage key are unchanged. |

To try the film's model on an unfamiliar song, expand **Repeat the film’s studio runs** at `/#studios`. Download the model and the 16-second score excerpt. In a fresh Neural Network Studio session use **Import Trained Model**, choose `flight-sample.wav` in **Uploaded Audio Inference**, then click **Infer Uploaded Audio**. The WAV is a mono extract from seconds 16–32 of the original launch score. It is separate from the 25-song dataset and is fetched only on request. The displayed confidence is the score for one predicted class. The model uses tempo alone.

The demo reads names and cached Fast BPM values from `public/default_features.json`. On those sorted values, `src/lib/tempo.ts` finds the global minimum within-group sum of squares in one dimension. The tests pin the launch film's group counts. If the cache changes, review the four counts, point range and the curated `public/launch/example.json` setup before replacing the film. Importing an example in the neural studio replaces the current labels and resets training. Use Export Labels & Setup and Export Trained Model before an import or leaving the studio. Only the latter includes learned weights. To recover the filmed model exactly, use Import Trained Model with `public/launch/example-trained-model.json`. Training snapshots follow the selected source row through the seeded split. If that row is held out, the display follows the first training row. Step mode follows the first song in each batch.

The landing page uses Geist Sans and Mono. Its interactive map has 25 selectable vertices. Their three colors encode the k = 3 tempo partition. The connecting strands, their positions and the animated particles illustrate the groups. The demo below plots the measured values. Select a track with the arrows, tap a point or use the track menu. Drag horizontally or use the bracket keys to turn the map. Its animation pauses off screen and respects reduced motion. `src/lib/songField.ts` defines the deterministic geometry shared with the film, and `src/lib/drawField.ts` projects it with Canvas 2D. There is no background image or remote renderer.

The studio links follow the selected song through two independent recorded runs. Click a point in the scatter plot to inspect its song. When two observations overlap, a second click reaches the other song. You can also focus the plot and use the arrow keys, Home and End. The scatter plot uses 25 measured PCA positions and the fifth assignment from one three-center K-means run in `src/lib/studioRun.json`. Its group sizes are 5, 12 and 8. A fresh initialization can differ. The network shows the output of the example model. During the static build, `src/lib/studioProbe.ts` evaluates the exported 1–8–2 ReLU weights on the saved input for each song ID. Its hidden-unit fill uses a saturating scale of activation / (1 + activation). The scores refer to the selected song only. Eight songs provided training labels and two were held out for validation. Fifteen were unlabeled. These two saved runs stay fixed while the visitor moves between songs or adjusts k in the separate live tempo demo. When updating the cache, regenerate `studioRun.json` and the example files together and run `npm test`. The launch page never imports labels or changes either workspace.

### Open a studio

**Open studio** in the hero goes to Cluster Studio. The two workspace links open their respective routes. Both studios use the same landscape layout on desktop and mobile. In portrait the controls are disabled and the page explains how to rotate. A direct portrait visit waits to mount the studio. Rotating during a session hides the existing workspace and pauses its audio. Rotating back reveals that same session. Leaving the studio is a separate action, so export any work you want to keep. The landing page, track map, tempo demo and launch film work in either orientation.

### Launch film

Choose the framing by rotating before tapping **Watch film** or **Play film**. That composition and the matching English and Simplified Chinese captions stay together through seeks, rotation and replay. A single native video element owns the clock and controls. The page does not request a media stream or a master until a visitor asks to play or download.

- Safari receives the HLS playlist on the original tap. Its media stack controls adaptive playback. The standard MediaSource path uses [hls.js light](public/launch/hls-license.txt) and starts at 360p. The main playlist has 270, 360, 540, 720 and 1080 pixels on the short edge, with 30 frames per second and stereo AAC audio at 48 kHz. The files have one-second independently decodable segments. With Save-Data, the main path starts at 270p and can rise to 360p.
- WebKit browsers with MediaSource and no native HLS use a second playlist. Its 288p, 432p, 576p and 720p pictures fit complete 16 × 16 H.264 blocks. This avoids a decoder failure observed in Linux WebKit when it reported padded picture dimensions during a resolution change. The first segment uses 288p, which is also the only level for this path with Save-Data. Both playlists reuse the 720p files.
- On a play gesture, the Chromium MediaSource path requests the selected opening segment, initialization file and variant playlist alongside the main playlist. It removes those resource hints after the first segment or on fallback. WebKit can duplicate those transfers and uses normal loading. The MediaSource player builds a small buffer before upgrading. If frame drops persist, it limits upcoming requests and lets the network estimator choose freely again after two smooth intervals of at least 90 frames each. Native HLS retains the device's own adaptation policy.
- If inline audio is denied, the player retries muted and offers **Turn sound on**. A stricter policy gets **Tap to play**. Network and decoder failures use a small fast-start MP4, a VP9/Opus WebM when supported and the independent 540p MP4. A valid previous position is restored on fallback. **Open MP4** bypasses the adaptive player.
- The 1080p web downloads, posters, captions, model and setup remain under `public/launch`. The original 48-second 60 fps MP4s have independent [landscape](https://www.musicmircluster.com/launch/masters/v1/music-cluster-landscape.mp4) and [portrait](https://www.musicmircluster.com/launch/masters/v1/music-cluster-portrait.mp4) links. They are never selected as streaming tiers.

### Build and verify the media

Use Node 22. Run `npm ci`, `npm test`, `npm run lint`, then `npm run build` and `npm run start`. The existing streams need no transcoder at build time. The dev and build scripts also run `npm run media:prepare`. This reads the numbered source pieces in `media/masters/v1` in order, verifies each full MP4 against the version manifest using SHA-256, then publishes it atomically under `public/launch/masters/v1`. These generated copies are ignored by Git. A standalone web server serving `public` should run this preparation first.

To regenerate both adaptive encodes for comparison, use FFmpeg with libx264, libvpx-vp9 and libopus, plus ffprobe.

```sh
npm run media:prepare
python3 scripts/encode-launch.py public/launch/masters/v1 /tmp/music-cluster-stream
```

The source films are 1920 × 1080 and 1080 × 1920 at 60 fps. For a replacement cut, review the timing and frame count in the encoder, match the example data and update posters, cues, transcript and independent downloads. Create a fresh version directory for any changed media. To assemble new master sources, change the version in `scripts/prepare-masters.mjs` first, then run `node scripts/prepare-masters.mjs --pack /path/to/master-directory`. It expects the two filenames above and refuses to pack over an existing version. Generate the matching stream directory, change the two versioned paths in `src/lib/filmSource.ts`, and verify playback and HTTP byte ranges on the deployment domain. Keep old URLs intact for shared links.

### Shared links and icons

The homepage, `/cluster` and `/ann` have independent titles, descriptions and canonical links in `src/lib/siteMetadata.ts`. The origin in `src/app/layout.tsx` points to the public domain. All three use the landscape poster for link previews. The browser mark lives in `src/app/icon.svg`. Older browsers can keep using the existing ICO. After editing the SVG, regenerate the mobile bookmark icon with the project's local Sharp installation.

```sh
node -e 'require("sharp")("src/app/icon.svg").resize(144,144).extend({top:18,bottom:18,left:18,right:18,background:"#050810"}).png().toFile("src/app/apple-icon.png")'
```

## ✨ Features

*   **Audio Input:** Upload your own audio files (`.wav`, `.mp3`, etc.) or use the built-in default song examples.
*   **Music Information Retrieval (MIR):** Extracts various audio features using **Essentia.js** running in a Web Worker. Selectable features include MFCCs, energy, entropy, key, spectral characteristics, rhythm, and tonal features.
*   **Data Processing:** Optionally scales numerical features (Standardization or Normalization) using a dedicated Web Worker, intelligently skipping one-hot encoded columns.
*   **Dimensionality Reduction:** Reduces high-dimensional feature vectors to 2D or 3D using **DruidJS** (supporting PCA, t-SNE, UMAP) in a Web Worker.
*   **K-Means Clustering:** Performs k-means clustering on the reduced data points using **TensorFlow.js** in a Web Worker.
*   **Step-by-Step Visualization:** Interactively observe the k-means algorithm's progress: centroid initialization, data point assignment, and centroid updates.
*   **Interactive Scatter Plot:** Visualize the final clusters in a 2D/3D scatter plot (using **Plotly.js**), with points colored by cluster, tooltips showing song titles, zooming, and panning.
*   **New Song Classification:** Upload a new song after training a model to see how it's classified within the existing clusters.
*   **Audio Visualization:** Interactive waveform and spectrogram visualization for each song using **WaveSurfer.js**, with logarithmic frequency scale and playback controls.
*   **Unique UI/UX:** Features a scifi aesthetic with neon and steam-ish elements, built with **Augmented UI**.

## ⚙️ Technology Stack

*   **Framework:** Next.js/React
*   **Language:** TypeScript
*   **MIR:** Essentia.js (@v0.1.3)
*   **Dimensionality Reduction:** DruidJS
*   **Clustering:** TensorFlow.js (@tensorflow/tfjs)
*   **Visualization:** Plotly.js, WaveSurfer.js
*   **UI Styling:** Augmented UI, Tailwind CSS
*   **Markdown Rendering:** react-markdown
*   **Concurrency:** Web Workers for computationally intensive tasks (Essentia, DruidJS, TensorFlow.js)
*   **Deployment:** Vercel

## 🚀 Getting Started

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/XiaoTianFan/Music-Cluster.git
    cd Music-Cluster
    ```
2.  **Install dependencies:**
    ```bash
    npm install
    # or
    yarn install
    # or
    pnpm install
    ```
3.  **Run the development server:**
    ```bash
    npm run dev
    # or
    yarn dev
    # or
    pnpm dev
    ```
4.  Open [http://localhost:3000](http://localhost:3000) in your browser.

### Regenerating `default_features.json`

From the `musiccluster` directory, after `npm install`, run `npm run regenerate-default-features`. The script uses **Essentia.js** (same as the app worker) and **FFmpeg** (via the `ffmpeg-static` devDependency) to decode each file under `public/audio/` and merge computed fields into `public/default_features.json`. Currently it updates **`onsetRate`** for every song entry. Pass `--dry-run` to print values without writing. Override the output path with `--output <path>`.

For adding new default songs, new cached features, or extending the script, see **`../product-docs/regenerate-default-features.md`** (from the repo root: `product-docs/regenerate-default-features.md`).

## 📂 Project Structure

```
├── public/
│   ├── audio/         # Default audio samples
│   ├── launch/        # Web films, artwork, captions and label example
│   ├── workers/       # Bundled JavaScript workers for deployment
│   ├── featureExplanations.json # Descriptions for MIR features
│   ├── algorithmExplanations.json # Descriptions for algorithms
│   └── default_features.json # Pre-computed features for default songs (optional cache)
├── scripts/
│   └── regenerate-default-features.cjs # Local cache regeneration (onset rate, etc.)
├── src/
│   ├── app/           # Next.js App Router pages (page.tsx, globals.css, layout.tsx, etc.)
│   ├── components/
│   │   ├── ui/        # Reusable UI elements (BasePanel, Button, etc.)
│   │   └── ...        # Panel components (SongListPanel, ControlsPanel, etc.), Dialogs
│   └── workers/       # TypeScript source code for Web Workers (Essentia, DruidJS, Kmeans, Data Processing)
├── eslint.config.mjs  # ESLint configuration (adjust if using a different name)
├── next.config.ts     # Next.js configuration
├── package.json       # Project dependencies and scripts
├── tailwind.config.js # Tailwind CSS configuration
├── tsconfig.json      # TypeScript configuration
└── README.md          # This file
```

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
