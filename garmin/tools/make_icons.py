"""Makes the launcher icons (the Discores icon's rings, on black) at the sizes the supported devices ask for.

Run from the garmin/ folder:  python tools/make_icons.py
Writes resources/drawables/launcher_icon.png (40 px, the default) and resources-iconNN/drawables/launcher_icon.png.
No third-party libraries needed.
"""
import os
import struct
import zlib

WHITE = (255, 255, 255)
GREEN = (27, 128, 78)   # the app icon's green
BLACK = (0, 0, 0)
SUB = 4                 # samples per pixel side, so small icons have smooth edges


def colour_at(r: float):
    """The Discores icon seen from the middle: white ring, green ring, white ring, green dot (r is the radius as a fraction of the size)."""
    if r > 0.47:
        return BLACK
    if r > 0.33:
        return WHITE
    if r > 0.23:
        return GREEN
    if r > 0.12:
        return WHITE
    return GREEN


def png(size: int) -> bytes:
    c = size / 2
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            total = [0, 0, 0]
            for sy in range(SUB):
                for sx in range(SUB):
                    px = x + (sx + 0.5) / SUB
                    py = y + (sy + 0.5) / SUB
                    col = colour_at((((px - c) ** 2 + (py - c) ** 2) ** 0.5) / size)
                    for i in range(3):
                        total[i] += col[i]
            row += bytes(t // (SUB * SUB) for t in total)
        rows.append(bytes(row))

    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def write(path: str, size: int) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png(size))
    print("wrote", path, f"{size}x{size}")


write("resources/drawables/launcher_icon.png", 40)
for size in (30, 35, 54, 60, 62, 65):
    write(f"resources-icon{size}/drawables/launcher_icon.png", size)
    with open(f"resources-icon{size}/drawables/drawables.xml", "w", encoding="utf-8", newline="\n") as f:
        f.write('<drawables>\n    <bitmap id="LauncherIcon" filename="launcher_icon.png"/>\n</drawables>\n')
