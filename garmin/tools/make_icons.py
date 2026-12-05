"""Makes the launcher icons (a green disc ring on black) at the sizes the supported devices ask for.

Run from the garmin/ folder:  python tools/make_icons.py
Writes resources/drawables/launcher_icon.png (40 px, the default) and resources-iconNN/drawables/launcher_icon.png.
No third-party libraries needed.
"""
import os
import struct
import zlib

GREEN = (60, 200, 110)
BLACK = (0, 0, 0)


def png(size: int) -> bytes:
    c = (size - 1) / 2
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            d = ((x - c) ** 2 + (y - c) ** 2) ** 0.5
            ring = 0.35 * size <= d <= 0.45 * size
            slash = d < 0.35 * size and abs((x - y)) < size * 0.05
            row += bytes(GREEN if ring or slash else BLACK)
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
