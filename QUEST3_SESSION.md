# Quest 3 session checklist

One seated headset session, about 40 minutes, covering everything the emulated tests can't: grip steering, haptics, audio, readability, frame rate and seated fit. Nothing since the 5196 build has been tried in a headset (see [HISTORY.md](HISTORY.md)).

While you drive, the game records itself (`?log=1`). Afterwards, one command turns the recording into a report. You supply what a log can't measure: your ratings in the [sheet below](#ratings-sheet), and a note of what each marker was.

**Markers.** Whenever something feels off (a stutter, steering that fights you, a sound that's wrong, something you can't read), **click either thumbstick down**. Two quick buzzes confirm it, if haptics work. Keep a phone voice memo running and say what it was; the report lists each marker with the time and what was happening.

## Before you put the headset on (10 min)

- [ ] `npm run build`. The recorder only exists in a fresh build.
- [ ] Start the game with **Play Z31 Upstream.cmd**, then open **http://127.0.0.1:5196/?log=1** in Chrome. The performance readout (`fps · calls`) should end in **· LOG**.
- [ ] Close GPU-heavy apps (LichtFeld Studio, RealityScan, Blender). Earlier benchmarks were skewed by them holding the RTX 4060 near 96%. Note anything you leave open: ______
- [ ] Connect Steam Link and SteamVR. Note the Steam Link refresh rate ______ Hz and its resolution/quality setting ______.
- [ ] Optional cross-check: open SteamVR's frame timing graph (SteamVR menu → Developer → Frame Timing) so you can compare it with the browser-side numbers afterwards.
- [ ] Audio: on the desktop, click **Ignition** and then **Tape** so the browser unlocks sound before VR. Note whether you're using headphones or the Quest speakers: ______
- [ ] Quality: **Balanced**. Rain: on. Traffic: on (the default).
- [ ] Start the voice memo.

## In the headset (in this order, about 25 min)

### A. Entry and fit (3 min)
- [ ] Sit and look straight ahead, then press **Enter VR**.
- [ ] **Stay parked for 30 s.** Stereo shaders finish linking in this window, and the report counts it separately. Objects may pop in; that's expected.
- [ ] Press **A/X** to recenter while looking forward.
- [ ] Is the eye height right? Can you see over the cluster hood to the road?
- [ ] Rest your hands at 10 and 2: does the rim sit where your hands expect it?
- [ ] Lean forward and sideways a little: does the cabin stay solid, with no seams or swimming?

### B. Readability, parked (5 min)
Read each one aloud for the memo. If you have to lean in or guess, drop a marker.
- [ ] The digital speedometer and the gear letter
- [ ] Odometer, then trip A/B (press the trip knob)
- [ ] Fuel, coolant, oil and volts gauges, plus the warning lamps during the start-up bulb check (cycle the ignition)
- [ ] Clock, and the HVAC set temperature and outside/inside display
- [ ] Radio frequency (switch to FM) and the tape title
- [ ] Lateral-g and MPG dials, and the compass
- [ ] The tooltip label that appears where the controller ray hits a switch
- [ ] Rear-view mirror image: legible? Does it shimmer?

### C. Audio, parked (4 min)
- [ ] Tape: play, FF, REW, APS, STOP/EJ (the cassette swaps), then play again
- [ ] Radio: band, SEEK, tune ±, DX on (106.5 FM appears only with DX), static between stations
- [ ] BASS, TREB, then **BAL and FAD: does the sound move the right way** in your ears?
- [ ] DOLBY (hiss changes), METAL, DEFEAT
- [ ] Fan off/low/high: is the fan audible over the music? Rain on the roof, then take a T-top off: does the rain sound change?
- [ ] Door chime (open the driver door), belt chime, hazard relay tick, your own horn
- [ ] Overall level: comfortable, or do you need to change the volume?

### D. Haptics (3 min)
- [ ] Trigger on any switch: a light tick?
- [ ] Squeeze grip on the wheel rim: one tap as you take hold?
- [ ] Click a thumbstick down: a double buzz?
- [ ] Bodysonic on with the tape playing, then intensity up and down: does the buzz follow the bass? Too strong, too weak or right?
- [ ] Bump a wall at walking pace: a strong single pulse?

### E. Grip steering (8 min)
- [ ] Put it in D. Hold the wheel with the **right hand only** and drive with the right trigger. Then **left hand only**: the left trigger brakes, and reverses from a stop.
- [ ] **Both hands.** Steer through the bend at moderate speed.
- [ ] Let go mid-turn: does the wheel self-centre smoothly?
- [ ] Hand-over-hand: release one hand, re-grip further round, carry on. Does the wheel jump?
- [ ] Full lock at low speed: is the wheel's range (about 115° each way) natural?
- [ ] Grab the rim naturally at 10 and 2, then 9 and 3, then the top. Every grab that fails to catch counts as a miss in the log, so don't hunt for the rim, just reach.
- [ ] Compare one stretch of thumbstick steering against your hands.
- [ ] Comfort: does the yaw-rate cap make turns feel too slow, or still too quick? Any queasiness? (Stop if so.)

### F. Frame-rate stress (5 min)
- [ ] Cruise at 55 km/h (SET) along the whole alley with traffic. Use high beams and the horn; pass and queue behind cars.
- [ ] T-tops off (rain falls into the cabin), wipers fast, Bodysonic on.
- [ ] Park, then spend 1 minute turning your head quickly left, right, up and down.
- [ ] Optional: take the headset off, set Quality to **Reduced effects**, re-enter VR, and repeat the cruise for 2 minutes. The report compares the two settings.

### Finish
- [ ] **End the VR session**: take the headset off and click **Exit VR** on the desktop page. This saves the last part of the log. Don't just close the tab.
- [ ] Stop the voice memo.
- [ ] Check that `evidence/quest3-sessions/<date-time>.ndjson` exists. The recorder also saves every 20 s, so even a crash keeps almost everything. If it couldn't reach the server, Chrome downloads `quest3-session-<id>.ndjson` instead; move that file into `evidence/quest3-sessions/`.

## After the session

```bash
node tests/quest-session-report.mjs
```

This reads the newest log and writes `-report.md` and `-report.json` next to it. Fill in the ratings sheet, then give me the report, the ratings and the marker notes from the memo.

### Reading the report
- **Frame budget**: 13.9 ms at 72 Hz, 11.1 ms at 90 Hz, 8.3 ms at 120 Hz. A frame counts as "missed" when it takes over 1.5× the budget.
- **Good enough**: steady-state p95 within about 10% of the budget, under 1% missed while moving, and no hitch over 100 ms after the entry window.
- **Hitches** list what happened in the second before each one (a control, a grab, a bump), which usually points at the cause.
- **Haptics** shows whether the runtime exposed an actuator for each controller and whether pulses were rejected. If you felt nothing and the counters show "no actuator", Chrome/SteamVR isn't passing haptics through. That's a different problem from pulses that are too weak.
- **Seated fit**: head position relative to the seated eye point. A large median "up" or "forward" offset means the seat/eye-height default is wrong for you.

## Ratings sheet

| Area | Item | OK / Marginal / Fail | Note |
|---|---|---|---|
| Fit | Eye height, view over the hood | | |
| Fit | Wheel where the hands expect it | | |
| Read | Speedometer / gear | | |
| Read | Odometer / trip / clock | | |
| Read | Small gauges and lamps | | |
| Read | HVAC and radio displays | | |
| Read | Controller tooltip labels | | |
| Read | Rear-view mirror | | |
| Audio | Tape and radio quality | | |
| Audio | Balance/fader direction | | |
| Audio | Fan/rain/chimes audible | | |
| Audio | Overall level | | |
| Haptics | Switch tick | | |
| Haptics | Wheel grab tap | | |
| Haptics | Bodysonic | | |
| Haptics | Bump | | |
| Steering | One hand | | |
| Steering | Two hands / hand-over-hand | | |
| Steering | Self-centre on release | | |
| Steering | Yaw-cap comfort | | |
| Frame rate | Felt smooth while driving | | |
| Frame rate | Felt smooth turning the head | | |

## What the log can and can't see

It records, while presenting:
- for every XR frame: the interval and the CPU time of the app's loop, speed, steering, hands on the wheel, distance to the nearest car, Bodysonic bass level, haptic strength, draw calls, head position, and flags (moving, audio, rain, T-tops, quality, shader linking, page hidden)
- events: controls used, grabs and missed grabs (with the hand's distance from the rim), releases, bumps, recenters, markers, visibility changes, and the session's frame rates, framebuffer size and controller profiles

Everything stays on this machine: it goes only to the loopback server and into `evidence/quest3-sessions/`. The raw `.ndjson` files are git-ignored; the reports can be committed.

It **can't** see:
- **Steam Link's encode/stream latency or frames dropped after the browser.** Compare with SteamVR's frame timing if you opened it.
- **GPU time.** The CPU figure is the JavaScript loop only.
- **How things feel**: comfort, loudness, and whether a pulse was felt. That's what the ratings and markers are for.

Recording is off unless the URL has `?log=1`, so normal play is unchanged.
