# Z31 reference pack (gathered 2026-11-10)

Research material for the Blender rebuild in `authoring/Z31-300ZX-master.blend`. Reference only: no pixels from these files go into game textures, and nothing here ships in `dist`.

## Folders

| Folder | Contents | Source list | Rights |
|---|---|---|---|
| `rm-sothebys-es19/` | 41 files from the RM Sotheby's Essen 2019 lot page for the master car. Each photo appears in two sizes, so there are about 20 distinct shots; the large copies are 1920 px. | `sources.json` | Copyright RM Sotheby's. Private research only. Do not commit or redistribute. |
| `wikimedia-commons/` | 21 photos of Z31 cars, mostly 1984 50th Anniversary cars, scaled to at most 3840 px. | `sources.json` (title, licence, author, page) | Free licences (public domain, CC0, CC BY, CC BY-SA). Attribution is required if any are ever shown. |
| `fsm-1984/` | 1984 factory service manual sections `GI.pdf` and `BF.pdf`, and the Anniversary Edition supplement `1984FSMAEsup.pdf`, from xenonzcar.com. | `sources.json` | Copyright Nissan. Private research only. |

`contact-sheet.html` shows the RM set as a grid when served by the dev server.

## Factory dimensions (service manual GI, 2-seater)

Read from the PDF's OCR text layer, not from the page image.

| Item | mm |
|---|---|
| Overall length | 4,335 |
| Overall width | 1,690; 1,725 with side molding |
| Overall height | 1,295 |
| Front tread | 1,415 |
| Rear tread | 1,435 |
| Front overhang | 945 |
| Rear overhang | 1,070 |
| Minimum ground clearance | 150 |

Check: 945 + 2,320 + 1,070 = 4,335, which matches the 2,320 mm wheelbase Wikipedia lists for the short-wheelbase car. The manual page itself was not viewed as an image, so the pairing of width values to models is my reading of the OCR order.

## Camera data found in the files

| Photo | Camera | Focal length | Note |
|---|---|---|---|
| RM exterior (`rm-es19-05`, `-07`) | Nikon D4S | 95 mm | 4:3 and 16:9 web copies are centred crops of one 3:2 frame |
| RM cabin (`rm-es19-11`, 16:9 copy `-34`) | Nikon D4S | 24 mm | |
| RM cluster (`rm-es19-13`) | Nikon D4S | 29 mm | taken from the driver's seat |
| `wc-14` | iPhone XR | 4.25 mm at 1.85x digital zoom | cropped from 4:3 to 3:2, vertical offset unknown |
| `wc-08` | Canon EOS 600D | 33 mm | |

`overlays/` holds the proof images: blockout geometry rendered through the solved cameras and laid over the photos.

## Gaps

- No true orthographic side, front, rear or top view. The closest are three-quarter photos.
- Door cards, seats and the cargo area are only covered by `wikimedia-commons/wc-14.jpg` and the RM cabin shot.
- `wc-16.jpg` is a later facelift body. Use it for general proportion only.
- Bring a Trailer blocks automated access, so its galleries were not used.
