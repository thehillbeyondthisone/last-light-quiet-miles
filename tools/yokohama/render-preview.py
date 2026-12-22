"""Render the launcher route card from the bundled map. Requires Pillow."""

import json
from math import dist
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
data = json.loads((ROOT / "src/z31/yokohama/map.json").read_text(encoding="utf-8"))
route = data["route"]["points"]
width, height = 1220, 850
water = "#102b38"
ink = "#e0eddf"
accent = "#ffc577"
im = Image.new("RGB", (width, height), water)
draw = ImageDraw.Draw(im)

# North is up. Reserve a margin around the whole circuit, independent of the
# source extract bounds, so revising the route also reframes the preview.
xs, zs = zip(*route)
cx, cz = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2
scale = min((width - 175) / (max(xs) - min(xs)), (height - 225) / (max(zs) - min(zs)))
area = data["bounds"]
cx = min(max(cx, area["minX"] + width / (2 * scale)), area["maxX"] - width / (2 * scale))


def screen(point):
    x, z = point[:2]
    return (round(width / 2 + (x - cx) * scale), round(height / 2 + (z - cz) * scale))


def points(feature):
    return [screen(p) for p in feature["points"]]


def typeface(size, bold=False):
    for name in (("segoeuib.ttf" if bold else "segoeui.ttf"),
                 ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


for feature in data["land"]:
    draw.polygon(points(feature), fill="#263c3e")
for feature in data["water"]:
    draw.polygon(points(feature), fill=water)
    for island in feature.get("holes", []):
        draw.polygon([screen(p) for p in island], fill="#263c3e")
for feature in data["buildings"]:
    draw.polygon(points(feature), fill="#354c4d")
for feature in data["roads"]:
    draw.line(points(feature), fill="#506463", width=max(1, round(feature["width"] * scale * 0.48)))
for feature in data["coastline"]:
    draw.line(points(feature), fill="#69918a", width=2)

line = [screen(p) for p in route]
draw.line(line, fill="#433325", width=12, joint="curve")
draw.line(line, fill=accent, width=6, joint="curve")
travel, next_arrow = 0.0, 290.0
for a, b in zip(route, route[1:]):
    length = dist(a[:2], b[:2])
    if length and travel <= next_arrow <= travel + length:
        dx, dz = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        x, y = screen((a[0] + dx*(next_arrow-travel), a[1] + dz*(next_arrow-travel)))
        draw.polygon([(x+12*dx, y+12*dz), (x-7*dx-7*dz, y-7*dz+7*dx),
                      (x-7*dx+7*dz, y-7*dz-7*dx)], fill=accent, outline="#684c2e", width=1)
        next_arrow += 720
    travel += length
x, y = line[0]
draw.ellipse((x-9, y-9, x+9, y+9), fill=ink, outline="#27362f", width=3)
small = typeface(18)
draw.text((x+15, y-2), "START", font=small, fill=ink, stroke_fill="#142a2e", stroke_width=3, anchor="lm")

labels = {
    "landmark-tower": ("Landmark Tower", -22, 15, "rm"),
    "ferris-wheel": ("Cosmo Clock 21", 16, 16, "lm"),
    "red-brick": ("Red Brick Warehouse", 16, -22, "lm"),
}
for poi in data["pois"]:
    label = labels.pop(poi["type"], None)
    if label:
        name, dx, dy, anchor = label
        x, y = screen((poi["x"], poi["z"]))
        draw.ellipse((x-4,y-4,x+4,y+4), fill="#9ad9ce")
        draw.line((x,y,x+dx,y+dy), fill="#9ad9ce", width=1)
        draw.text((x+dx+(4 if dx>0 else -4),y+dy), name, font=small, fill=ink,
                  stroke_fill="#183137", stroke_width=3, anchor=anchor)

draw.rounded_rectangle((38, 36, 399, 135), radius=5, fill="#0b222c", outline="#45646a", width=1)
draw.text((58, 46), "Yokohama Waterfront", font=typeface(30, True), fill=ink)
km = sum(dist(a[:2], b[:2]) for a, b in zip(route, route[1:])) / 1000
draw.line((60, 109, 90, 109), fill=accent, width=5)
draw.text((104, 109), f"{km:.2f} km  /  driving circuit", font=small, fill=ink, anchor="lm")
draw.text((width-65, 46), "N", font=typeface(20, True), fill=ink, anchor="mt")
draw.polygon([(width-65, 72), (width-73, 99), (width-65, 94), (width-57, 99)], fill=ink)

x, y = 50, height-46
bar = round(250 * scale)
draw.line((x, y, x+bar, y), fill=ink, width=3)
for tick in (x, x+bar):
    draw.line((tick,y-5,tick,y+2), fill=ink, width=2)
draw.text((x,y-11), "250 m", font=small, fill=ink, stroke_fill=water, stroke_width=2, anchor="lb")
draw.text((width-42,height-38), "© OpenStreetMap contributors · ODbL", font=typeface(15), fill=ink,
          stroke_fill=water, stroke_width=2, anchor="rb")
im.save(ROOT / "public/launcher/yokohama.png", optimize=True)
