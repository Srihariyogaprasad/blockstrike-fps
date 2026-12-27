# BLOCKSTRIKE

A browser-based, anonymous multiplayer arena FPS. The game server owns movement, match state, bots, weapon timing, hit detection, and scores.

## Run locally

```sh
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite serves the client and proxies `/ws` to the authoritative server on port 3000. Use `npm run dev` while developing.

For the production build:

```sh
npm run typecheck
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). The production server serves `dist/client`, `/health`, and `/ws`. Set `PORT` to change the port.

## Deploy the frontend and game server

Vercel serves the static Vite client; it does not host the persistent, 60 Hz WebSocket simulation. Deploy the game server separately to an always-on Node host such as Render.

### Game server (Render)

1. Create a Render Web Service from this repository and use the included `render.yaml` (or configure the service manually).
2. The build command is `npm ci --include=dev && npm run build:server`; the start command is `npm start`. The service listens on Render's injected `PORT` and exposes `/health`.
3. Keep `SERVE_CLIENT=false` on the game server. `ALLOWED_ORIGINS` is optional and accepts a comma-separated list of exact frontend origins, for example `https://blockstrike.vercel.app`. When unset, browser origins are allowed so the first deployment can connect.
4. Use an always-on instance for persistent multiplayer WebSockets; scale its resources to match expected concurrent rooms.

### Frontend (Vercel)

1. Import the repository into Vercel. It uses `vercel.json` to run `npm run build:client`, publish `dist/client`, and route client-side paths to `index.html`.
2. In Vercel project settings, add `VITE_WS_URL` with the Render service origin, for example `https://blockstrike-server.onrender.com`. The browser converts `https` to `wss` and appends `/ws`; an explicit `wss://.../ws` value works too.
3. Redeploy the frontend after setting the variable. Once the Vercel origin is known, optionally set the matching exact origin in Render's `ALLOWED_ORIGINS` and redeploy the server.

## Private invites

Choose **CREATE PRIVATE ROOM** on the start screen to generate and copy a five-character room invite link. Share the copied link; guests can enter their callsign and press **PLAY** to join that room. Room codes are 4–6 uppercase letters or digits. A room supports up to eight human players; a full room returns a clear error. Clearing the room-code field returns to public matchmaking.

## Controls

WASD to move, Space to jump, Shift/C to slide, right mouse button to aim, left mouse button to fire, R to reload, and Q/F or the mouse wheel to swap between the primary gun and combat knife. Tab shows the scoreboard and Esc opens the pause menu. Mobile uses a movement joystick and exactly three combat buttons (GUN/KNIFE, FIRE/ATTACK, JUMP); dragging FIRE/ATTACK also aims, and a quick joystick tap slides.

Open **Settings** from the start screen or pause menu to tune look, ADS, and mobile fire-drag sensitivity; FOV; master volume and mute; crosshair color; arena lighting; and mobile-only aim assist. Settings are saved locally in the browser. Choose Day, Sunset, Night, or Auto Cycle from Settings, or use the start-screen time pill to cycle presets quickly. Remote players are rendered from a short timestamped interpolation buffer; shots include that rendered time so the server can validate against the same target positions with a strict rewind limit.
