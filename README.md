# Long Light

An arcade racer about one day of driving. Four roads at four hours, from dawn to midnight.
The game uses WebGL 2 and Three.js. All models, textures, effects and music are generated in code.

[Play in your browser](https://pantharshit007.github.io/long-light/) or open `dist/index.html` directly after building for offline play.

## Race friends on Wi-Fi

1. One driver downloads **LAN race → Download host** or uses `dist/long-light.cjs` from this project. On a computer with Node.js 20 or newer, run `node long-light.cjs` in the file's folder. This single file includes the game and server.
2. Open the printed Wi-Fi address in a browser. Enter a driver name, leave the room code blank and choose **Create room**.
3. Friends on the same network scan the room QR code or open the displayed link, enter their own names and choose **Join room**. They only need a browser with WebGL 2. A room code also works from the same host's start screen.
4. Pick a car and paint. The room host chooses one of four tracks and one to three laps. Changing the race resets readiness. When all guests are ready, the host can start a race for 2–8 people.
5. Keep the command running. Use **Back to room** for a rematch and Ctrl+C in the terminal to shut down.

Use a trusted private network. The server listens on all IPv4 interfaces on port 8787 by default. Set `PORT` to change it. If the QR code shows a VPN or virtual network, select **Change address** until it shows the host's Wi-Fi address. The loopback address 127.0.0.1 works only on the host machine. Allow the app on the private network if prompted. Guest Wi-Fi with client isolation can prevent connections.

The computer runs the race clock, collisions, boost pickups and finish order. The browser sends controls and interpolates the cars between updates. Opening the race menu or switching tabs leaves the clock running. After the winner finishes, the other drivers have 30 seconds to finish. Disconnecting forfeits a grid spot. When the room leader leaves, the next connected driver takes over as long as the server is running.

## Controls

| Action | Keys | Gamepad |
| --- | --- | --- |
| Steer, accelerate, brake | Arrows or WASD | Stick, triggers |
| Drift | Down or S while steering | Left trigger, RB or B |
| Hold to boost | Space, Shift or E | X or LB |
| Music on or off | M | — |
| Camera, look back | C, Q | View, Y |
| Back on the road, menu | R, Esc | —, Menu |

On touchscreens the car accelerates automatically. Slide your left thumb to steer. Use Drift and Boost on the right.
Steering help in Settings leans the car into bends and eases it off walls.

## Finding speed

- Accelerate in the last half-second before Go for a faster launch and a 20% refill.
- Tap the brake while turning for a slide, hold for a tighter turn. Release the brake and hold boost to straighten up and accelerate out of a slide.
- Drift, slipstream, jump and make close, clean passes to charge boost. A clean pass adds 16%.
- Rivals target the same canisters. Blue adds 12% and returns after 1.5 seconds. Gold fills the bar and returns after 14 seconds.
- Start with two of four boost blocks. Hold to accelerate, then release to stop spending charge. A blue striped block shows the target for a perfect boost when you start with more than 25% charge.
- When the fill reaches the striped block, release and press again within 0.35 seconds. Keep holding to maintain ice-blue perfect boost. A quick second press outside the block gives a shorter red burst. On a full bar, tap and immediately hold for a violet full blast.
- Choose Easy, Normal, Hard or Expert rivals in the garage. Expert rivals carry more speed through corners and keep pushing even when far ahead.

## Publishing

Pushes to `main` run the tests, build both files and deploy `dist/` to GitHub Pages. The game runs directly in a browser. LAN rooms run on a player's computer using the [downloadable host](https://pantharshit007.github.io/long-light/long-light.cjs).

## Development

    npm ci
    npm run build          # produces dist/index.html and dist/long-light.cjs
    npm run watch          # rebuilds both files on source changes
    npm run lan            # builds and runs the LAN host
    npm test               # physics, AI, pickup and room tests
    npm run test:browser   # Chromium, a real-time LAN lap, rematch and standalone checks

For browser tests, install Chromium with `npx playwright-core install chromium` or set `CHROMIUM_PATH` to an existing Chromium executable.
The `#test` fragment exposes `window.game` and turns off automatic rendering for scripted checks.

The driving model and rival strategy live in `src/physics.js`, shared pickup rules in `src/charges.js` and pass and launch rewards in `src/race.js`.
`src/main.js` coordinates the game. The LAN browser client is in `src/lan.js`, the WebSocket room logic in `server/server.js` and the authoritative simulation in `server/race.js`.
