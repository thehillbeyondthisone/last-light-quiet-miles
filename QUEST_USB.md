# XR Lite USB debugging and profiling

XR Lite runs **on the standalone Quest 3 in Quest Browser**. USB carries local
files, debugging and measurements. Use Quest Browser for these tests; Quest Link
and Steam Link render a different execution path.

## Connect

Google Android Platform Tools are installed locally on this PC. For a new checkout,
run `npm run quest:setup`. It downloads the official Windows package into ignored
`.runtime/`, without changing PATH. Node.js 22+ supplies the remote debugger client.

Connect a USB data cable, wake/unlock the Quest and accept **Allow USB debugging**.
Developer Mode must be enabled. “Always allow from this computer” is optional.
Open **Launch Midnight Z31.cmd**, choose **XR Lite** in the garage and press **Connect Quest**, or run:

```sh
npm run quest:connect
```

The connector starts/reuses the verified XR Lite server, forwards port 5197 over
USB, opens Quest Browser if needed, and finds its remote debugger. It reuses an
existing XR Lite tab. Close duplicate XR Lite tabs if asked; use `--serial SERIAL`
when several ADB devices are attached. It never resets the shared ADB server.

## Inside the Quest

1. Open `http://localhost:5197/xr-lite.html?profile=1` in **Quest Browser**.
2. Choose **Comfort**, sit facing forward, and press **Enter VR**.
3. Point at **IGNITION**, pull the trigger, then do the same with **CRUISE**.
4. Keep the headset on and the app visible during capture. B / Y parks immediately.
5. To test **Clearer**, exit VR, select it, then enter again. Framebuffer scale
   changes require a new XR session.

USB authorization and the browser's VR entry gesture/permission require the person
wearing the headset. Source edits may reload the page and require entering VR again.
Headset sleep and system menus can pause callbacks.

## Capture and inspect

```sh
npm run quest:diagnostics
npm run quest:watch -- --seconds 30

# Record current use, coordinating optional OVR hardware capture too.
npm run quest:capture -- --seconds 60 --label comfort-baseline --warmup 10

# Reset the car, start a repeatable guided drive, and park when finished/cancelled.
# Requires visible immersive VR in the matching detail setting first.
npm run quest:benchmark -- --route highway --detail comfort --seconds 120

npm run quest:mark -- --label stutter-at-tunnel
npm run quest:stop
node tools/quest/connect.mjs flush

# Rebuild a saved report offline.
npm run quest:report -- evidence/quest3-usb/SESSION.ndjson
```

With `?profile=1`, the **development build** records automatically. Capture commands
finish/save the previous recording before starting a fresh labeled run. Incomplete
uploads are preserved; new captures are refused until they can be saved.

The recorder uses bounded buffers, batched requests and sequence deduplication.
App-facing commands restore the USB port route. Capture/watch loops also repair it
and flush queued telemetry when an interruption is detected. After reconnecting
USB, run `quest:connect`, then `quest:stop` before refreshing the page.

Files in ignored `evidence/quest3-usb/`:

- `SESSION.ndjson`: streamed samples, events and diagnostic snapshots.
- `SESSION-report.json` / `.md`: timing distributions and capture integrity.
- `record-TIMESTAMP.json` / `benchmark-TIMESTAMP.json`: source fingerprint,
  settings, diagnostic snapshots and associated hardware paths.
- `metrics-TIMESTAMP/`: new/changed OVR Metrics CSVs from the capture window.

Reports separate XR entry/steady, desktop and hidden callbacks. They include
p50/p95/p99 intervals, JavaScript loop CPU, draw/triangle counts, errors and markers.
In-memory summaries identify their bounded retained window; offline NDJSON reports
analyze all uploaded frames and mark incomplete captures.

**Browser callback cadence and JS CPU are not GPU execution time or compositor FPS.**
The requested 72 Hz is never substituted for an unavailable measured session rate.
Use hardware CSVs to assess GPU cost, stale compositor frames and thermal behavior.
A short run does not validate a full lap or a warm-device 20–30 minute session.

## Hardware metrics

OVR Metrics Tool is installed on the connected Quest. `quest:capture` and
`quest:benchmark` request CSV recording when available and retrieve new/changed
files afterward. They preserve existing manually started captures. A delivered
broadcast alone is not treated as proof of hardware samples.

```sh
npm run quest:metrics
npm run quest:metrics:start
# Use the experience while wearing the headset.
npm run quest:metrics:stop
npm run quest:metrics:pull
```

If no CSV appears, run `node tools/quest/connect.mjs metrics-open`, select **Basic**
or **Advanced** on the Stats tab, enable CSV recording if needed, then return to
Quest Browser and enter VR. Actual session activity is required. Advanced counters
may require MQDH/ovrgpuprofiler configuration; the CLI does not claim availability.

Use Meta Quest Developer Hub's Performance Analyzer/Perfetto for deeper CPU/GPU
investigation. For interactive browser inspection, open `chrome://inspect/#devices`
on the PC and inspect Midnight Coast / XR Lite. The CLI evaluates only the selected
XR Lite origin/path; unrelated browser tabs are not debugged.

## Troubleshooting

- **Unauthorized:** accept the debugging prompt inside the headset.
- **No device:** wake/unlock it, check Developer Mode, and use a data cable.
- **Old server on 5197:** stop that server, then rerun `quest:connect`. The connector
  refuses an unrelated process and does not terminate it.
- **Upload queue / connection refused:** reconnect USB, run `quest:connect`, then
  `quest:stop`. Keep the page open so buffered records can be retried.
- **No XR frames:** put the headset on, enter VR, and leave the app visible.
- **Detail needs re-entry:** exit VR, select the requested detail, and enter again.

## Verification

```sh
npm run test:quest
npm run test:quest:browser
npm run test:xr-lite
npm run build:xr-lite
```

Browser tests use IWER to verify stereo/control and the complete
record → HTTP → NDJSON → report flow. They do not measure physical Quest speed.
Production removes the profiler, benchmark controls and emulator. The recording
endpoint exists only in the loopback Vite dev server and validates origin, body
size, IDs and sequence consistency.

Official references:
[USB browser debugging](https://developers.meta.com/vr/documentation/web/browser-remote-debugging/),
[OVR Metrics commands](https://developers.meta.com/vr/documentation/unreal/ts-ovrmetricstool/),
[Android Platform Tools](https://developer.android.com/tools/releases/platform-tools).
