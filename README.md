# Three-Band Audio Preamplifier: 3D Simulation

A 3D simulation of a microphone preamplifier for a school public address (PA) system.
It has separate **bass**, **mid** and **treble** knobs, and you can hear the sound change when you turn them.

**Live simulation:** https://YOUR-USERNAME.github.io/audio-preamplifier-simulation/

## The problem

A school wants clear voice in its classrooms and assembly hall. The preamplifier takes the small signal from a
microphone, lets the user boost or cut three frequency bands, and sends the result to three power amplifiers.

## How to use it

1. Open the link and press **Play sound**.
2. Choose a sound: music, a low, mid or high tone, or your own microphone.
3. Turn the **Bass**, **Mid** and **Treble** knobs from ×0.3 to ×3. You can also drag the knobs in the 3D picture.
4. Drag the picture to turn it, scroll to zoom, and double-click to go back.
5. Open **Menu** for the frequency graph, the labels and a short explanation.

Use headphones with the microphone. Without them, the speakers may whistle.

## How the circuit works

Microphone → Preamp → Three filters → Three knobs → Mixer → Three outputs

| Stage | What it does | Main parts |
|---|---|---|
| Preamp | Makes the microphone signal 45.5 times larger | 2.2 kΩ, 100 kΩ |
| Bass | 19.4 Hz to 251 Hz | 8.2 kΩ + 1 µF, 6.34 kΩ + 100 nF |
| Mid | 251 Hz to 2,022 Hz | 6.34 kΩ + 100 nF, 7.87 kΩ + 10 nF |
| Treble | 2,022 Hz to 5,961 Hz | 7.87 kΩ + 10 nF, 2.67 kΩ + 10 nF |
| Knobs | Gain of each band from 0.30 to 3.04 | 36.5 kΩ, 11 kΩ, 100 kΩ potentiometer |
| Mixer | Adds the three bands together | 4 × 33 kΩ |
| Outputs | Three buffers for three power amplifiers | 3 op-amps |

The 3D board shows 7 LM358N chips (14 op-amps). To show 4 TL074 chips instead, change `CHIP` at the top of `script.js`.

## Values to compare with the real circuit

Gain from the preamp output to the final output, calculated by the simulation:

| Knobs | 100 Hz | 700 Hz | 3.5 kHz |
|---|---|---|---|
| All at ×1 | 1.07 | 1.15 | 1.14 |
| Bass at maximum | 2.88 | 1.55 | 1.22 |
| Mid at maximum | 1.64 | 2.97 | 2.09 |
| Treble at maximum | 1.11 | 1.56 | 2.60 |
| All at minimum | 0.32 | 0.35 | 0.34 |

The bands overlap because each filter is simple (first order). So one knob also changes its neighbours a little.

## Limits

- The op-amps are ideal. Noise, distortion and clipping are not simulated.
- The 3D board shows the right parts, but it is not a wiring guide.

## Files

| File | Purpose |
|---|---|
| `index.html` | The page |
| `style.css` | Colours and layout |
| `script.js` | Circuit calculation, sound and 3D model |
| `three.min.js` | 3D drawing library (three.js) |

There is nothing to install. Open `index.html`, or publish the folder with GitHub Pages.

## Team

Shaggar Institute of Technology

- Add your names here

## Credits

- [three.js](https://threejs.org) (MIT License)
- Barlow font (SIL Open Font License)
- Simulation code written with help from Claude, an AI assistant
