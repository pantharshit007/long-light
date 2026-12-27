# Long Light

An arcade racer about one day of driving. Nine roads from before dawn to midnight, including the island circuit at Marea Keys, a jungle with swinging logs and a fen with no light but your own.
No two days are the same: weather, direction, rivals and ramps change with the date.
The game uses WebGL 2 and Three.js and needs a browser and phone from about 2020 or later. All models, effects and music are generated in code. Ground, rock, snow, asphalt, leaves and bark start from photographs of real surfaces by [ambientCG](https://ambientcg.com) and [Poly Haven](https://polyhaven.com) (CC0), packed into `src/art/ground.webp` and `src/art/leaves*.webp`. The two boost bottles and the boost icon in `src/art` are drawn as vectors (`nitro.svg`), and the brake pedal is a picture of a 3D model. They are packed into the page. The passing cars, the horns and six of the drivers' lines in `src/sound` are recordings supplied by the project's owner. The other ten lines are made with [ElevenLabs](https://elevenlabs.io). The splashes and the drops on the windscreen are from [BigSoundBank](https://bigsoundbank.com) (CC0). The swinging logs, the breaking headlight, the jungle birds and the marsh at night are new takes of public-domain recordings, made with [earshot](https://github.com/Leonxlnx/earshot).

[Play in your browser](https://pantharshit007.github.io/long-light/) or open `dist/index.html` directly after building for offline play. Opened as a file, the browser won't let it load the recordings in `dist/sound`, so you hear plain generated horns and whooshes and no voices. `npm run lan` plays offline with every sound.

## Race friends on Wi-Fi

1. One driver downloads **LAN race → Download host** or uses `dist/long-light.cjs` from this project. On a computer with Node.js 20 or newer, run `node long-light.cjs` in the file's folder. This single file includes the game, its sounds and the server. Download it from the website: a page opened straight from disk can't add the recorded sounds.
2. Open the printed Wi-Fi address in a browser. Enter a driver name, leave the room code blank and choose **Create room**.
3. Friends on the same network scan the room QR code or open the displayed link, enter their own names and choose **Join room**. They only need a browser with WebGL 2. A room code also works from the same host's start screen.
4. Pick a car and paint. The room host chooses one of nine tracks, one to three laps and the day: Classic, Today or a new one. Changing the race resets readiness. When all guests are ready, the host can start a race for 2–8 people.
5. Keep the command running. Use **Back to room** for a rematch and Ctrl+C in the terminal to shut down.

Use a trusted private network. The server listens on all IPv4 interfaces on port 8787 by default. Set `PORT` to change it. If the QR code shows a VPN or virtual network, select **Change address** until it shows the host's Wi-Fi address. The loopback address 127.0.0.1 works only on the host machine. Allow the app on the private network if prompted. Guest Wi-Fi with client isolation can prevent connections.

The computer runs the race clock, collisions, boost pickups and finish order. The browser sends controls and interpolates the cars between updates. Opening the race menu or switching tabs leaves the clock running. After the winner finishes, the other drivers have 30 seconds to finish. Disconnecting forfeits a grid spot. When the room leader leaves, the next connected driver takes over as long as the server is running.

## Controls

| Action | Keys | Gamepad |
| --- | --- | --- |
| Steer, accelerate, brake | Arrows or WASD | Stick, triggers |
| Drift | Down or S while steering | Left trigger, RB or B |
| Tap to boost | Space, Shift or E | X or LB |
| Music on or off | M | — |
| Camera, look back | C or the camera button, Q | View, Y |
| Back on the road, menu | R, Esc | —, Menu |

On phones and tablets the game is always landscape. It goes full screen and locks sideways where the browser allows it. Where it can't, such as on iPhone or with rotation lock on, the picture turns itself, so just hold the phone sideways. Only the LAN join form stays upright, for typing. Turn full screen off in Settings.
The car accelerates automatically. With your left thumb, turn the rim of the wheel or slide sideways from the hub. The wheel comes to your thumb if you land beside it. **Wheel sensitivity** in Settings sets how far you have to turn it. If you prefer buttons, set **Steer with** to Arrows for a left and a right arrow. The brake pedal and Boost are on the right.
**Cornering help** in Settings leans the car into bends and eases it off walls. Turning it off doesn't change the wheel or the arrows.

**Picture** in Settings picks the graphics. On phones, Auto favours smooth steering and High favours sharper detail. Both draw fewer pixels when frame times rise. Low draws the fewest, for slower devices. On desktop, High adds soft sun shadows, ambient occlusion, sunlit mist and planar reflections on water and wet roads. Desktop Auto uses those effects on computers with four or more cores and draws fewer pixels if the graphics chip can't keep up.

The game draws close to 60 pictures a second even on a 120 Hz screen, and none while it is paused, so a laptop stays cool.

## A different day

Every race happens on a day, shown on the road screen. **Today** follows the calendar, so everyone on the same date gets the same one, even offline. **New weather** deals another: the sky, the direction, what is on the road and the goal. **Classic** is the original dry road, and time trial starts there.

A day sets:

- **Direction.** Any road can run in reverse.
- **Weather.** Rain leaves standing water that splashes up as you hit it (on the dashboard camera a sheet of it covers the windscreen: about half of the view is gone for a second, then it runs off over the next two or three), frost puts ice in the bends that melts as the race goes on, and blown sand covers one side of the road. Slippery patches cut your grip but pay extra charge if you drift through them. Rivals see them coming too.
- **Canisters, ramps and barrels** (or logs), which move around the road.
- **Rivals who suit it.** Sam is quickest on a dry road and careful on a slippery one. Elon barely lifts in the wet. Mark takes every shortcut. Sundar covers the inside line. Jensen brakes late and runs wide on the last lap. Yuki saves boost for the last lap. Dario is fast off the line and fades.
- **A goal**, such as three clean passes or a race without damage. Your progress shows next to the clock.

On a computer the speed dial and boost bar are at the bottom right. On a phone the speed is at the top, over the boost bar, with the clock and your goal in small windows on either side and the map below the buttons. The arc around the map is your health, with the percentage in the dial at its end.

Blue and gold diamonds on the map show available boost bottles. Turquoise markers show ramps and red diamonds warn of barrels and logs. Look for the bright double chevrons along the outside of a bend. Costa Lume, Redwall and Marea Keys also have lit tunnels.

The brake pedal on a phone works like the down arrow: it stops the car, reverses it once it stands still, and drifts when you steer.

On a computer the two cars nearest to you are named on the road during a race, with their place and how far off they are, and ringed on the map. The name goes away once a car is within about 30 m, so it never covers a close fight.

Each road has three suns: win a race, beat the target lap and complete a goal. Suns open four extra paints. Every car and road is open from the start. Lap records and ghosts are kept separately for each direction and kind of weather.

After a race, **Try again** runs the same one again, **New weather** keeps the road and deals a new day, and **Next road** moves on.

## Police chase

You are wanted, and the police want a word. Pick **Police chase** on the title screen, then a road and a car. The Police setting in the garage sets how good they are.

The plate under the clock always shows your task and how much of it is left. Its lower edge is the three steps:

1. **Survive** the first 35 seconds.
2. **Break away** until every police car is at least 110 m (360 ft) from you. The number is how far you still have to go, and it turns red while they gain on you.
3. **Stay clear** for 7 to 10 seconds, depending on the Police setting. If they catch up, this bar drains and you are back at step 2.

- **Busted** if you are held almost still with police beside you until the red bar fills (the plate counts down the seconds you have to break out), or if your car gives out. Police ram you, and there are no repairs.
- **Shake them off** by threading the gap in a roadblock or taking a ramp shortcut. Either one leaves them scrambling for 10 to 13 seconds, which is your moment to boost.
- **Ram them.** Steer into a patrol car or boost into the back of it. The bar over its roof shows what is left of it, and pushing it into a wall costs it more. Each takedown pays bounty and refills 35% of your boost. A heavier car hits harder.
- **Side roads** split them up. Two cars follow you down the dirt while the others wait for you to come back.
- **Heat** climbs from 1 to 5. More cars join, some come at you from in front, and roadblocks come more often.
- **Bounty** grows faster at higher heat. You keep it only if you get away, so choose when to run.

## Finding speed

- Accelerate in the last half-second before Go for a faster launch and a 20% refill.
- Tap the brake as you turn. Keep steering into the bend to drift. Hold the brake for a tighter line or to swing the tail into the next bend.
- The counter measures your slide in metres or feet. Straighten the wheel, countersteer or tap Boost to exit. On a phone you can slide your thumb straight from the brake to Boost.
- A clean exit after at least 18 m (59 ft) and 0.45 seconds gives a short burst of speed. The longer the drift, the bigger the burst, up to 105 m (344 ft).
- Drift, slipstream, jump and make close, clean passes to charge boost. A clean pass adds 16%.
- Rivals target the same canisters. Blue adds 12% and returns after 1.5 seconds. Gold fills the bar and returns after 14 seconds.
- Start with two of four boost blocks. Tap once to boost until the charge runs out. Brake in a straight line to cancel early. A blue striped block shows the target for a perfect boost when you start with more than 25% charge.
- When the fill reaches the striped block, the gauge and the Boost button light up with a short sound. Tap again then for ice-blue perfect boost. A quick second press outside the block gives a shorter red burst. On a full bar, double tap for a violet full blast.
- Choose Easy, Normal, Hard or Expert rivals in the garage. Expert rivals carry more speed through corners and keep pushing even when far ahead.

## Ramp shortcuts

Pick **Lagoon · 14:15** to race Marea Keys. Follow the gold arrows on the right for Lagoon Express, the first of its three shortcuts. Costa Lume, Sol Basin and Haku Sound each have two more. Selva Balam has two, over the treetops and across the river. All eleven work in solo and LAN races.

At a shortcut sign, line up with the marked ramp at speed (about 100 km/h or 60 mph). Clear the gap to take the shorter upper road, collect blue canisters and drop back onto the main road. Steer past the ramp to stay on the lower road. The map shows upper roads in gold.

## Oncoming traffic

Cars, vans and trucks come the other way in the left-hand lane, in every mode and in LAN rooms.

- **How fast you meet decides the damage.** Nose to nose with a hatchback, you lose about a fifth of your health at 50 km/h and two fifths at 100. From about 145 km/h, or 110 against a truck, the car is a wreck. In a race that costs a few seconds of repairs. In a police chase you are busted.
- Running into the back of one costs less, and a glancing touch costs up to 22%. Skim past at speed without touching and you gain 10% boost.
- **Wrecks are solid.** Drive into one, or into a rival or police car that has crashed, and you shove it aside. You lose some speed but no health.
- Rivals and police steer around it, and sometimes get it wrong. In a chase, drivers hear the sirens when you are about 125 m away: they indicate, slow down and move to the side of their lane, just inside the white line.
- **Busy** roads have more cars, and some come in pairs: one close behind another, or two side by side as one creeps past the other. They keep to their own half of the road, so there is always a way through on yours. Hit the first of two close cars and the second runs into it.
- **Angry drivers.** Hit someone and they shout at you: a "Hey!" when it costs you under 10% health, swearing when it costs more. Pass very close at speed and you may get an "Oi, watch it!" or a "Too close!". **Driver voices** in Settings turns all of this off.
- **Oncoming traffic** in Settings switches between Off, Light and Busy, also in the middle of a race. The lap you change it in doesn't count as a best lap. LAN hosts choose it for the room.
- The cars are in the same places every time you start a given road and day. Best laps and ghosts are kept separately for each traffic setting.

## Swinging logs

Selva Balam at 10:20 has no barrels. Five tree trunks hang on ropes over the road and swing from side to side.

- Watch for the red and white sign and the timber frame. Every log swings at the same speed, so aim for the side it has just left.
- It hangs lowest over the middle of the road, and rises as it swings out. You can drive under the high end.
- Slip past or under one at speed for 8% boost. Get hit and it costs you health, speed and your line.
- Rivals, police and oncoming drivers wait for their moment too. Sometimes they get it wrong.
- In LAN races the logs swing by the shared race clock, so everyone sees them in the same place.

## Driving in the dark

Raven Fen at 02:30 has no moon and no street lamps. All you can see is what your headlights reach.

- **Read the reflectors.** They shine back from far beyond your beam: white down the middle, red on the left edge, amber on the right, and green where a side road leaves.
- **Boost is full beam.** While you boost, the light reaches about 190 m instead of 118.
- **Look after your headlights.** Below 62% health one of them goes out, and the beam gets shorter and narrower until the car is repaired. Close to a wreck, the other one flickers.
- The mist shows your beam, rivals and oncoming cars show theirs, and those pale green dots by the road are eyes.

## Photo mode

Pause and choose **Take a photo**. Drag to turn the camera and scroll or pinch to zoom. To move it, use W A S D and Q and E for down and up, drag with the right mouse button or with Shift held, or drag with two fingers on a touchscreen. **Back to the car** resets the view.

## Side roads

Every road has two dirt side roads, marked by a wooden signpost and a gap in the barrier. Turn off, go the long way round and join the road again further on. They cost you time against rivals, and the tyres slide more, but drifts charge 30% faster there, and blue and gold bottles wait along the way. The map shows them in a dashed tan line.

## Race rules

- Single race lasts three laps. The full day tour combines the original four courses. Time trial lets you chase your best lap.
- In solo Elimination, the last car drops out every 20 seconds. Stay ahead of the cut seven times to win.
- Both drivers are protected from damage during car contact and for one second afterward. Hard wall strikes and fast barrel hits otherwise cost up to 8% health per impact. At zero health the car stops for three seconds while the race continues. Repairs restore full health and give you 1.5 seconds of protection to rejoin the pack. Manual recovery cannot skip repairs.
- A hurt car shows it: scratched paint, dents, cracked glass, a dead headlight, parts that rattle and then fall off, smoke and finally flames. It never slows you down, and it is only for show, except at Raven Fen, where the dead headlight is one you need.
- Take turquoise ramps for a straight jump and normal airtime boost. Pink ramps have a raised outer edge that launches a barrel roll. Land it for an extra 25% boost. Orange barrels slow you down when smashed and return after 12 seconds.

## Publishing

Pushes to `main` build both files and deploy `dist/` to GitHub Pages. The game runs directly in a browser. LAN rooms run on a player's computer using the [downloadable host](https://pantharshit007.github.io/long-light/long-light.cjs).

## Development

    npm ci
    npm run build          # produces dist/index.html, dist/sound and dist/long-light.cjs
    npm run watch          # rebuilds both files on source changes
    npm run lan            # builds and runs the LAN host

The driving model and rival strategy live in `src/physics.js`, shared pickup rules in `src/charges.js` and pass and launch rewards in `src/race.js`.
Oncoming traffic is in `src/traffic.js` (rules, shared with the LAN host) and `src/traffic-view.js` (how it looks).
The sounds of passing cars and their horns are timed in `src/passing.js`, what drivers shout is in `src/drivers.js`, everything else you hear is in `src/audio.js`, and `src/recordings.js` loads every recording once. To add one, put it in `src/sound` and list it in `src/sounds.js`.
The swinging logs are in `src/logs.js` (rules, shared with the LAN host) and `src/hazard-view.js`. The headlight beam at Raven Fen is in `src/headlights.js`, the reflectors in `src/reflectors.js`. Plants are placed in `src/flora.js`, grown in `src/trees.js` and `src/grass.js` and drawn in `src/forest.js`. Landmarks are placed in `src/landmarks.js`, houses are in `src/houses.js`, and the temples, stones and masts in `src/ruins.js`. Walls, rails, lamps, bridges, tunnels and the start are in `src/furniture.js`. All of these are built from the parts and materials in `src/arch.js`. The crowd, the police and the driver are sculpted and posed in `src/people.js`.
Side roads and shortcuts are laid out in `src/routes.js`, and the finish and arrest scenes are in `src/scene.js`.
Police chase rules and pursuit driving are in `src/chase.js`, the siren in `src/siren.js`, patrol car looks in `src/police.js`, and car wear and falling parts in `src/car.js`.
`src/day.js` turns one seed into a day, `src/surface.js` lays out what is on the road for the tyres, the rivals and the picture alike, and `src/rivals.js` holds each driver's habits. The LAN host and the browser build the same day from the same seed, so only the seed is sent.
Graphics settings per device are in `src/quality.js`. The world is drawn at well under half of the screen's pixels, and `src/post.js` rebuilds the full picture from the last few frames. Anything that moves by itself therefore has to tell it how (see `movers` there). Dithered fades and noise use `uFrame`, so that they average out. Ambient occlusion, mist, motion blur and the colour grade are in the same file. While a road loads, `rehearse` in `src/main.js` draws one of everything, because a graphics driver finishes a shader only when it is first drawn with.
The light and haze every material shares are in `src/atmos.js`, the scanned ground layers in `src/ground.js`, the hills and crags in `src/terrain.js`, and car bodies in `src/car-body.js` and `src/car-paint.js`. Far shadows are drawn once per road, and the clouds are painted a small tile at a time in `src/sky.js`, not on every frame.
Soft shadows are in `src/shadows.js`, reflections in `src/mirror.js`, the northern lights in `src/aurora.js` and the shared roughness map in `src/atmos.js`.
`src/main.js` coordinates the game and `src/stage.js` keeps it landscape on touchscreens. Size UI in `cqw` and `cqh`, not `vw` and `vh`, so it stays right when the stage is turned. The LAN browser client is in `src/lan.js`, the WebSocket room logic in `server/server.js` and the authoritative simulation in `server/race.js`.
