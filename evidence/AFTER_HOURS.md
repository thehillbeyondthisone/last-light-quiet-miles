# Midnight Z31 · After hours

Desktop playtest, 20 December 2026. [Cockpit guide](../Z31_README.md#after-hours) · [Music cues](../NSANE_DRIVE.md)

## Side A

[Start NSANE](http://127.0.0.1:5196/?drive=nsane&car=master) with the rebuilt Anniversary car. The [uninterrupted lap](side-a-drive.json) completed 4,510 m in 261 seconds in Chrome with zero contacts and one road book entry. The car continued under cruise after the tape ended. **Space** parked it, **I** turned off the engine and **P** restarted the tape on accessory power.

| Moment | Observation |
| --- | --- |
| [Fork](side-a-19-junction-driving.png) | The painted arrows split the local and expressway routes. |
| [Tunnel](side-a-47-tunnel-driving.png) | The guided car passed the covered section at 72 km/h. |
| [Harbor](side-a-150-harbor-building.png) | The cranes and the far shore appeared at 2.8 km. |
| [End of tape](side-a-237-return-runout.png) | At 4,233 m the cassette stopped once. The road and wipers kept moving. |
| [East Port](side-a-261-home-runout.png) | About 24 seconds later the rain intensity had risen from 0.23 to 0.46. Two cooling ticks were recorded after parking. |

The first 14 seconds included a 1.08 second frame hitch. The median of the once-per-second in-game FPS readings over the lap was 60. This includes a real music session and occasional screenshots.

## Bay Rest and Yokohama

- [Bay Rest](bay-departure-radio.png) · [Listen to Last Ferry](last-ferry.wav) · [Two taps and the reply](ferry-reply.wav). The WAV samples come from the game mixer with the engine off and the window down. They contain the original procedural broadcast and cabin sounds.
- The [departure check](bay-departure.json) measured a 51 m pullout in about 19 seconds. The radio stayed tuned through East Port and the next fork. The car entered the local harbor branch at 1,308 m with zero contacts. Starting from the overlook earned no partial lap.
- The [mixtape check](mixtape-audio.json) measured 439.45 and 662.11 Hz at the output for the two successive 440 and 660 Hz test cassettes. Leaving the mix preserved playback and reloading restored the order in silence.
- [Bay 03 under LSD](after-hours-coast-lsd.png) · [All four layers](after-hours-coast-active.png) · [Cosmo Clock through the T-top](after-hours-harbor-peak.png). See the [Coast](after-hours-coast.json) and [Yokohama](after-hours-harbor.json) checks for scene and sound readings.

## How to reproduce the checks

With the local cassette present, run `npm run build` and `node serve.mjs` from the project directory. Leave the server on 127.0.0.1 port 5196. The desktop checks use headless Chrome with hardware acceleration.

| Check | Command | What it exercises |
| --- | --- | --- |
| Drive | `npm run test:side-a` | The real recording and a complete lap from one click. No timeline or position edits. |
| Listening stop | `npm run test:bay:browser -- --listen` | Cold start in Bay 03, radio, two answered horn taps, guided exit with wheel physics, next local branch and manual brake. Writes a short sample from the game's own output. |
| Mixtape | `npm run test:mixtape:browser` | Two generated test tones through the deck, end stop, leave mix and quiet reload. |
| After hours | `npm run test:after-hours:browser` | All four effects alone and together, pause, clear, replay, then a tunnel check from a fixed test position. |
| DMT transitions | `node tests/after-hours-browser.mjs --timing` | Two 9.5 second windows with no screenshots or viewport changes, followed by the combined effects check. |
| Yokohama | `npm run test:after-hours:harbor` | A staged passenger view of Cosmo Clock on the bridge. The view is set for inspection. |
| Core | `npm test` and `node --test tests/startup-compile.test.mjs` | Driving physics, sound, trip memories, shader preparation and the other existing systems. |

### Performance

One run per build in desktop Chrome at 1280 × 720, ANGLE D3D11 on a GeForce RTX 4060. The repeatable benchmark uses the rebuilt car, fixed camera paths, engine and wipers on, cassette paused. These measurements are samples, and a single run cannot establish a speedup.

| Section | Before | After | 95th percentile frame time before / after |
| --- | ---: | ---: | ---: |
| City | 51.9 fps | 59.6 fps | 33.4 / 16.8 ms |
| Expressway | 57.1 fps | 55.9 fps | 33.1 / 16.8 ms |

The benchmark reached the title in 34.8 seconds before and 43.3 seconds after. The desktop Coast now prepares the stereo display and submits two extra frames before enabling the title. In a separate Bay Rest check the 20.4 second freeze on entry fell below one second. Cold starts and first frames still vary.

The [two DMT transitions](after-hours-timing.json) ran at 1440 × 900 with the cassette on at Bay Rest. They produced 569 and 571 frames with no interval over 100 ms, no pending shader links and a steady 60 fps after the first 3.5 seconds. Both returned to zero spatial intensity within the first 100 ms after **Z**. These are separate measurements from the driven lap, taken after adding the last transparent warmup draw.

The full cockpit uses Three’s WebGL2 backend. Separate rain and windshield checks passed on WebGPU and WebGL2. Neither rain check found drops penetrating the test roof. Both windshield checks changed 437 pixels under spectral dispersion and returned to zero residual on clear. No physical headset or phone was measured.
