#!/usr/bin/env python3
"""Create files for error-path tests (stdlib only, no Pillow needed).

Usage: python3 make_test_images.py [output_dir]

  black.png        800x1200 black image  -> expect 422 UNREADABLE_RECEIPT + row in error_logs
  blank_white.png  800x1200 white image  -> expect 422 (not a receipt)
  fake.jpg         plain text named .jpg -> expect 400 VALIDATION (magic bytes check)
  tiny.gif         1x1 GIF               -> allowed type, unreadable content
"""
import os
import struct
import sys
import zlib


def png(width, height, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "test-data"
    os.makedirs(out, exist_ok=True)
    files = {
        "black.png": png(800, 1200, (0, 0, 0)),
        "blank_white.png": png(800, 1200, (255, 255, 255)),
        "fake.jpg": b"This is not an image. MZ\x90\x00 pretend executable\n",
        "tiny.gif": b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,"
                    b"\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;",
    }
    for name, data in files.items():
        with open(os.path.join(out, name), "wb") as f:
            f.write(data)
        print(f"wrote {os.path.join(out, name)} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
