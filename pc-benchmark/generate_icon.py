#!/usr/bin/env python3
"""
Generates multi-resolution Windows icon (pc-benchmark/astraforge.ico: 32x32, 48x48, 64x64)
with embedded 32-bit RGBA PNG frames for AstraForge3D-PC-Benchmark.exe.
"""
import math
import os
import struct
import zlib


def make_png_rgba(w: int, h: int, pixels_rgba: bytearray) -> bytes:
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(pixels_rgba[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def render_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    cx = (size - 1) * 0.5
    cy = (size - 1) * 0.5
    rad = size * 0.46
    for y in range(size):
        for x in range(size):
            nx = (x - cx) / rad
            ny = (y - cy) / rad
            r2 = nx * nx + ny * ny
            idx = (y * size + x) * 4

            # Rounded squircle mask
            sq = abs(nx) ** 3.6 + abs(ny) ** 3.6
            if sq > 1.08:
                continue
            alpha = max(0.0, min(1.0, (1.08 - sq) * 10.0))

            # Deep obsidian-sapphire background gradient
            bg_r = 12 + int(22 * max(0.0, 1.0 - r2))
            bg_g = 20 + int(44 * max(0.0, 1.0 - ny * 0.6))
            bg_b = 42 + int(78 * max(0.0, 1.0 - ny * 0.7))

            # Outer glowing cyan tech ring
            ring_d = abs(math.sqrt(r2) - 0.80)
            ring = max(0.0, 1.0 - ring_d * 14.0)

            # Central 3D Diamond / "A" Prism Emblem
            diamond = abs(nx) * 1.28 + abs(ny + 0.04)
            in_diamond = max(0.0, min(1.0, (0.68 - diamond) * 12.0))
            facet_light = 0.55 + 0.45 * (-nx * 0.7 - ny * 0.7)

            # Speedometer / Benchmark needle arc at top-right
            angle = math.atan2(-ny, nx)
            arc = 0.0
            if -0.2 < angle < 2.2:
                arc_d = abs(math.sqrt(r2) - 0.64)
                arc = max(0.0, 1.0 - arc_d * 18.0)

            r = bg_r + int(ring * 35 + arc * 245)
            g = bg_g + int(ring * 205 + arc * 175)
            b = bg_b + int(ring * 245 + arc * 55)

            if in_diamond > 0.01:
                dr = int((45 + 195 * max(0.0, facet_light)) * (0.75 if nx > 0 else 1.0))
                dg = int(185 + 65 * max(0.0, facet_light))
                db = int(245)
                if ny > 0.12 and abs(nx) < 0.16:
                    # Gold core spark
                    dr, dg, db = 255, 205, 88
                r = int(r * (1.0 - in_diamond) + dr * in_diamond)
                g = int(g * (1.0 - in_diamond) + dg * in_diamond)
                b = int(b * (1.0 - in_diamond) + db * in_diamond)

            buf[idx + 0] = max(0, min(255, r))
            buf[idx + 1] = max(0, min(255, g))
            buf[idx + 2] = max(0, min(255, b))
            buf[idx + 3] = max(0, min(255, int(alpha * 255)))
    return make_png_rgba(size, size, buf)


def build_ico(out_path: str) -> None:
    sizes = [32, 48, 64, 128]
    pngs = [render_icon(s) for s in sizes]
    header = struct.pack("<HHH", 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    entries = bytearray()
    for s, data in zip(sizes, pngs):
        w_byte = 0 if s >= 256 else s
        entries.extend(struct.pack("<BBBBHHII", w_byte, w_byte, 0, 0, 1, 32, len(data), offset))
        offset += len(data)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(header)
        f.write(entries)
        for data in pngs:
            f.write(data)
    print(f"Generated {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    root = os.path.dirname(os.path.abspath(__file__))
    build_ico(os.path.join(root, "astraforge.ico"))
