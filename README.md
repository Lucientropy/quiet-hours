# Quiet Hours

A first-person stealth game that runs in the browser. It's 1:30 AM on the fourth floor of an apartment building. Pick the locks, steal what you can carry while the tenants sleep, drop the loot at the stairwell, and be gone before dawn.

## Play locally

No build step. Serve the folder and open it:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Three.js loads from jsDelivr through an import map in `index.html`.

## Controls

| Key | Action |
| --- | --- |
| W A S D, mouse | Move and look |
| C | Toggle crouch (quiet and hard to see) |
| Shift | Run (loud) |
| E | Interact; hold to take an item or leave |
| F | Torch |
| G | Throw a coin to lure someone |
| Esc | Pause |

Lockpicking: scroll or Q/E sets tension, mouse or A/D moves the pick, and holding click or Space lifts a pin. Let go as the binding pin reaches the shear line. Too much tension seizes the pick and breaks it. Spool pins kick back unless you ease the tension. K kicks the door in, which is very loud.

## How the sneaking works

- Every footstep makes noise depending on the floor: carpet is quiet, tile is loud, and the pale worn boards creak.
- Walls and closed doors muffle sound. Tenants build up alertness from what they hear and calm down over time.
- A loud snore masks your noise, so move on the snore. One tenant doesn't snore and sleeps lightly.
- Shining the torch in a sleeper's face wakes them.
- An awake tenant sits up, switches on the lamp, and goes to check where the noise came from. If they see you, they call the police: you have 45 seconds to reach the stairwell.
- The cat in apartment 4 meows when you get close.
- A spare key is hidden somewhere in the hallway.

## Code layout

- `js/data.js`: floor plan, furniture, loot, tenants, locks
- `js/level.js`: builds the 3D level; collision, line of sight, sound muffling, A* paths
- `js/residents.js`: tenants and the cat
- `js/humans.js`: loads the tenant models and poses their bones (sleeping, getting up, walking, running)
- `models/`: the tenant models (MakeHuman, CC0; see `models/CREDITS.md`)
- `js/lockpick.js`: the lockpicking minigame
- `js/audio.js`: synthesised sound (no audio files)
- `js/main.js`: game loop, player, interaction, HUD, endings
