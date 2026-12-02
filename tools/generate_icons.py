#!/usr/bin/env python3
"""
Generates crisp multi-density PNG launcher icons for AstraForge 3D Mobile Engine APK
without external imaging library dependencies.
"""
import math
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, rgba_bytes: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)  # filter type 0
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def render_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    cx = (size - 1) * 0.5
    cy = (size - 1) * 0.5
    rad = size * 0.46

    for y in range(size):
        ny = (y - cy) / rad
        for x in range(size):
            nx = (x - cx) / rad
            idx = (y * size + x) * 4

            # Rounded squircle mask
            sq = (abs(nx) ** 4.2 + abs(ny) ** 4.2) ** (1.0 / 4.2)
            if sq > 1.03:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue
            alpha = 1.0 if sq < 0.98 else max(0.0, (1.03 - sq) / 0.05)

            # Deep cosmic studio background gradient
            bg_r = 12 + int(22 * (1.0 - (ny * 0.5 + 0.5)))
            bg_g = 19 + int(38 * (1.0 - (ny * 0.5 + 0.5)))
            bg_b = 38 + int(68 * (1.0 - (ny * 0.5 + 0.5)))

            # Glowing outer ring
            ring_d = abs(math.hypot(nx, ny) - 0.80)
            if ring_d < 0.055:
                glow = (0.055 - ring_d) / 0.055
                bg_r = min(255, int(bg_r + 45 * glow))
                bg_g = min(255, int(bg_g + 195 * glow))
                bg_b = min(255, int(bg_b + 235 * glow))

            # Isometric 3D cube projection
            u = nx * 1.45
            v = ny * 1.45
            # Hexagonal silhouette of isometric cube
            in_hex = abs(u) <= 0.62 and (abs(u) * 0.577 + abs(v)) <= 0.72
            if in_hex:
                if v < -abs(u) * 0.577 + 0.02 and v < 0.02:
                    # Top mirror face (bright cyan-white reflection)
                    r, g, b = 175, 238, 255
                elif u < 0.0:
                    # Left sunlit metallic face
                    r, g, b = 52, 168, 245
                else:
                    # Right shaded deep cobalt face with rim highlight
                    r, g, b = 28, 92, 188

                # Crisp glowing internal edges
                e1 = abs(u) < 0.035 and v >= 0.0
                e2 = abs(v - (-abs(u) * 0.577)) < 0.035 and v <= 0.04
                if e1 or e2:
                    r, g, b = 235, 252, 255
            else:
                r, g, b = bg_r, bg_g, bg_b

            buf[idx] = max(0, min(255, r))
            buf[idx + 1] = max(0, min(255, g))
            buf[idx + 2] = max(0, min(255, b))
            buf[idx + 3] = int(alpha * 255)

    return bytes(buf)


def main() -> None:
    densities = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    for folder, px in densities.items():
        out = os.path.join("android-test-app", "res", folder, "ic_launcher.png")
        write_png(out, px, px, render_icon(px))
        print(f"Generated {out} ({px}x{px})")


if __name__ == "__main__":
    main()
