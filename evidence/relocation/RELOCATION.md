# Project relocation — 7 October 2026

Old active path: `C:\Users\fillt\Documents\Codex\2026-10-05\task\threejs-conference-z31`

New active path: `C:\Users\fillt\source\repos\threejs-conference-z31`

The established repos folder contained the existing openc2e repository; the destination project did not exist. This was a same-volume directory move, with no overwrite or permanent data deletion. All 2,871 files (204,626,298 bytes) and 3,300 file/directory entries matched the complete SHA256/timestamp inventory immediately after relocation, including .git, installed dependencies, city/reference assets, local audio, checkpoints, evidence, source, built game and materials guide. All 56 saved Library metadata streams also matched. The before/after manifests and verification records are in this folder and in the original task's timestamped relocation-record folder.

No external runtime project dependency was found. The older `night-drive` prototype stays at its original task path. Only its two research images cited by the active material notes were copied into `evidence/interior-research/prior-reference/`; hashes matched, and the originals remain unchanged. Those research-only images remain excluded from builds/Git by the existing ignore rule. Material reference metadata now points to the in-project copies. The user's original Downloads music was not moved or modified; the game's own local-audio MP3 moved with the project and still matches its recorded SHA256.

Launchers, server, fetch helper and test paths already derive the project directory from their script locations or the current project directory, so no runtime code/configuration changes were necessary. Current Markdown location instructions and the local-copy music metadata were updated. Historical raw test/provenance JSON retains original locations to preserve its meaning. The portable HTML bytes and Library metadata remain unchanged.

Only the verified project's server (old PID25900) was stopped. No unrelated application or runtime/security setting was changed. Server/browser verification results will be recorded in smoke-tests.json. No driving, headset or performance benchmark is part of this relocation.

Run the game with `Play Z31 Upstream.cmd` (http://127.0.0.1:5196/), the live guide with `Explore Z31 Materials.cmd` (http://127.0.0.1:5196/materials.html), or open `Z31 Materials Guide.html` directly from disk. The normal server is restarted from the new folder after relocation.

Verification completed: six relocation smoke checks passed with zero browser errors and zero failed asset requests. Both GLBs, HDRI, wet-pavement maps, decoder libraries and all six video routes loaded. Actual local MP3 decoded (237.816s) and its clock advanced. Live guide and portable direct-file guide opened from the new folder; material toggle worked, and the portable guide made no network requests. Git HEAD is unchanged. New project server PID3608 is running from the new path. See completed.json for Explorer confirmation and final details. Original Downloads MP3 still exists with the recorded hash; the independent night-drive folder remains. No heavy benchmarks were run.
