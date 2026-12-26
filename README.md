# ![Poppy Cheese — The original Three.js runner](.github/readme-cover.svg)

**Keep Poppy ahead of the knife.** Steer across a kitchen board, dodge mousetraps and keep moving. The game runs in the browser with Three.js.

## Controls

| Move | Keyboard | Touch |
| --- | --- | --- |
| Left | **A** | Hold the left control |
| Right | **D** | Hold the right control |
| Jump | **Space** | Tap the up arrow |

## Run locally

Use Node.js 24 as in CI.

```sh
npm ci
npm run dev
```

Open the local address printed by the development server. Use `npm run build` and `npm run preview` to inspect a production build.

Run `npm test` with Chrome installed. Set `CHROME_PATH` to your Chromium or Chrome executable if it differs from `/usr/bin/google-chrome`. The local browser fixture renders the first frame, then exercises controls, resizing and retry without continuous GPU rendering.

## Inside the game

[Scene and controls](src/main.js) · [3D models](public/models) · [Lighting](public/hdri)

The model folders include their own credits. Keep those notices with the assets.
