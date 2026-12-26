"""Rebuild the terminal PNGs from the command guide. Requires rsvg-convert only."""

from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

assets = Path(__file__).resolve().parents[1] / "assets"
output = assets / "yggdrasil"
output.mkdir(exist_ok=True)
ns = "http://www.w3.org/2000/svg"
ET.register_namespace("", ns)
ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
guide = ET.parse(assets / "odin-commands.svg").getroot()
defs = guide.find(f"{{{ns}}}defs")


def export(name, viewbox, width, *layers):
    svg = ET.Element(f"{{{ns}}}svg", viewBox=viewbox)
    svg.extend([defs, *layers])
    subprocess.run(
        ["rsvg-convert", "--width", str(width), "-o", output / f"{name}.png"],
        input=ET.tostring(svg), check=True,
    )


# Keep the circular frame and gems, but omit the guide's connecting wires.
bezel = defs.find("*[@id='bezel']")
bezel.remove(bezel.find(f"{{{ns}}}path"))
for name in ("Odin", "Huginn", "Muninn", "Mimir"):
    portrait = guide.find(f"*[@class='{name.lower()}']")
    portrait.attrib.pop("transform")
    for label in portrait.findall(f"{{{ns}}}text"):
        portrait.remove(label)
    export(name, "-108 -108 216 216", 320, portrait)

sky = guide.find("*[@clip-path='url(#top)']")
next(label for label in sky if label.text == "COMMAND GUIDE").text = "YGGDRASIL"

# Feather the two landscape panels into the terminal background.
for axis in ("x", "y"):
    fade = ET.SubElement(defs, f"{{{ns}}}linearGradient", id=f"fade-{axis}",
                         x2=str(int(axis == "x")), y2=str(int(axis == "y")))
    for stop, opacity in [(0, 1), (0.12, 0), (0.88, 0), (1, 1)]:
        ET.SubElement(fade, f"{{{ns}}}stop", {
            "offset": str(stop), "stop-color": "#081521", "stop-opacity": str(opacity)
        })
    ET.SubElement(sky, f"{{{ns}}}rect", x="0", y="0", width="500", height="288",
                  fill=f"url(#fade-{axis})")
    ET.SubElement(sky, f"{{{ns}}}rect", x="508", y="0", width="500", height="288",
                  fill=f"url(#fade-{axis})")
export("wordmark", "0 0 500 288", 750, sky)
export("tree", "508 0 500 288", 750, sky)
