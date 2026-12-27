# Roll Call

A first-person 3D horror game that runs in a desktop browser. You are Sam, kept in detention after school. When the teacher takes attendance, your own voice answers from the wrong side of the room.

Hide in lockers, hold still during roll call, then turn your stolen voice into a weapon.

![Ms. Vale chasing the player down a school hallway](docs/chase.jpg)
![Holding the Echo Caster in the gym](docs/gym.jpg)

## Play

Download [docs/index.html](docs/index.html) (use GitHub's **Download raw file** button) and open it in your browser. The whole game is in that one file, and it works offline.

You need a keyboard, a mouse and a browser with WebGL 2. It has been tested most in Chromium-based browsers such as Chrome and Edge. Headphones help.

**Content note:** a monster chases you, with sudden sounds and some flashing light. Settings has options for reduced flashing and reduced motion.

| Key | What it does |
|---|---|
| WASD and mouse | Move and look |
| Shift | Sprint |
| C | Crouch |
| E | Use, hide, pick up |
| F | Flashlight |
| 1, 2 or wheel | Switch weapon |
| Click | Fire |
| Tab | Map |
| Esc or P | Pause |

If the browser refuses to capture the mouse, drag to look and press Space to fire.

If it runs slowly, choose a lower graphics level in Settings and reload the page.

## Build it yourself

You need Node 22.12 or newer.

    npm ci
    npm run dev          # local development build
    npm test             # simulation tests
    npm run build        # production site in dist/ (static, works from any subdirectory)
    npm run test:e2e     # browser scenarios; run `npm run build` first
    npm run single       # dist-single/index.html, the whole game in one file
    npm run pages        # the same one file, written to docs/index.html

Browser tests need `npx playwright install chromium`.

`src/game`, `src/actors` and `src/world` are the simulation, which has no graphics and is covered by tests. `src/view` draws it, `src/audio` and `src/ui` react to its events, and `src/main.ts` runs the loop. The numbers to tune are in `src/content/tuning.ts`.

## Credits

Built with [Three.js](https://threejs.org), TypeScript and Vite. The voices are synthetic, made with the Kokoro text-to-speech model, and no real person was recorded. All other sound is generated while you play. See [docs/assets.md](docs/assets.md) for sources and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for licences.
