Author note: This is a game I made over the weekend. I wanted to test the performance of current models' capability on creating a cool looking game on browser. And I had ton of fun building, playing with it, and I might be still playing it in the future and iterating over it slowly.

---

# Long Light

[Play in your browser](https://pantharshit007.github.io/long-light/) · [Download the LAN host](https://pantharshit007.github.io/long-light/long-light.cjs)

Long Light is an arcade racer that takes you from before dawn to midnight across nine roads. Weather, traffic, rivals and shortcuts change each day. Race solo, beat your best lap, outrun the police or play with up to seven friends on Wi-Fi.

Built with Three.js. You'll need a browser with WebGL 2.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Steer, accelerate and brake | Arrow keys or WASD | Stick and triggers |
| Drift | Down or S while steering | Left trigger, RB or B |
| Boost | Space, Shift or E | X or LB |
| Change camera / look back | C / Q | View / Y |
| Reset car / pause | R / Esc | — / Menu |
| Toggle music | M | — |

On a phone or tablet, hold the screen sideways. The car accelerates automatically. Steer on the left and brake or boost on the right. You can switch from the wheel to arrows in Settings.

## Race on Wi-Fi

1. On a computer with Node.js 20 or newer, download the LAN host above and run `node long-light.cjs` from its folder.
2. Open the address printed in the terminal, enter your name and select **Create room**.
3. Friends on the same Wi-Fi can scan the room's QR code or open the same address and enter the room code. Keep the terminal open while you race.

Use a trusted private network. The host listens on all IPv4 interfaces on port `8787` by default. If the QR code points to a VPN, select **Change address** to choose your Wi-Fi address.

## Local development

With Node.js 20 or newer installed, run these commands from the project root.

```sh
npm ci
npm run lan
```

Open the local address printed in the terminal. This also works for solo play with all recorded audio.

- `npm run build` builds the game and standalone LAN host in `dist/`.
- `npm run watch` rebuilds when source files change.
- `node --test` runs the tests.

Pushes to `main` deploy the game to GitHub Pages.

To deploy on Vercel, import the repository there and keep the detected settings, which come from `vercel.json`. Then enable Web Analytics in the project's Analytics tab and redeploy. Only Vercel builds include the analytics script; the GitHub Pages site and the LAN host do not.

## Credits

The models, effects and music are generated in code. Surface textures come from [ambientCG](https://ambientcg.com/) and [Poly Haven](https://polyhaven.com/) (CC0). Audio includes original recordings, voices made with [ElevenLabs](https://elevenlabs.io/), water sounds from [BigSoundBank](https://bigsoundbank.com/) (CC0) and public-domain recordings adapted with [earshot](https://github.com/Leonxlnx/earshot).

## License

The game code is available under the [MIT License](LICENSE). Third-party assets retain their respective licenses.
