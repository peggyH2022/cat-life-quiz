#!/usr/bin/env python3
"""
Batch image optimizer for cat-life-quiz.
Converts raw images in assets_raw/ into WebP files in assets/ while
strictly preserving aspect ratio (no stretching):
  - bg/      -> fit within 720x1280 (WebP quality 78)
  - cats/    -> fit within 512x512  (WebP quality 80)
  - results/ -> fit within 512x512  (WebP quality 80)
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Tuple

try:
    from PIL import Image, ImageOps
except ImportError as exc:
    print(
        "[ERROR] Pillow is not installed. Please run:\n"
        "  python -m venv .venv\n"
        "  .venv\\Scripts\\pip install Pillow",
        file=sys.stderr,
    )
    raise SystemExit(1) from exc

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}

CATEGORY_CONFIG = {
    "bg": {"size": (720, 1280), "quality": 78},
    "cats": {"size": (512, 512), "quality": 80},
    "results": {"size": (512, 512), "quality": 80},
    "scenes": {"size": (512, 512), "quality": 80},
    "endings": {"size": (960, 720), "quality": 82},
}
DEFAULT_CONFIG = {"size": (512, 512), "quality": 80}


def resolve_safe_dir(base_dir: Path, target: Path) -> Path:
    """Ensure target path remains inside the project root."""
    resolved_base = base_dir.resolve()
    resolved_target = target.resolve()
    if resolved_target != resolved_base and resolved_base not in resolved_target.parents:
        raise ValueError(f"Path escapes project root: {resolved_target}")
    return resolved_target


def optimize_single_image(
    src_path: Path,
    dst_path: Path,
    target_size: Tuple[int, int],
    quality: int,
) -> Tuple[int, int, Tuple[int, int], Tuple[int, int]]:
    """Resize preserving aspect ratio (no stretching) and save as WebP."""
    raw_bytes = src_path.stat().st_size
    dst_path.parent.mkdir(parents=True, exist_ok=True)

    with Image.open(src_path) as img:
        img = ImageOps.exif_transpose(img)
        orig_size = img.size

        has_alpha = img.mode in ("RGBA", "LA") or (
            img.mode == "P" and "transparency" in img.info
        )
        img = img.convert("RGBA" if has_alpha else "RGB")

        # Image.thumbnail preserves the exact original aspect ratio without stretching or cropping.
        img.thumbnail(target_size, Image.Resampling.LANCZOS)
        new_size = img.size

        img.save(
            dst_path,
            format="WEBP",
            quality=quality,
            method=6,
        )

    out_bytes = dst_path.stat().st_size
    return raw_bytes, out_bytes, orig_size, new_size


def main() -> int:
    project_root = Path(__file__).resolve().parent.parent

    parser = argparse.ArgumentParser(
        description="Optimize assets_raw/ images to WebP in assets/ (aspect ratio preserved)."
    )
    parser.add_argument(
        "--src",
        type=Path,
        default=project_root / "assets_raw",
        help="Source raw assets directory (default: ./assets_raw)",
    )
    parser.add_argument(
        "--dst",
        type=Path,
        default=project_root / "assets",
        help="Output WebP assets directory (default: ./assets)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-convert even if destination WebP is newer than source.",
    )
    args = parser.parse_args()

    src_dir = resolve_safe_dir(project_root, args.src)
    dst_dir = resolve_safe_dir(project_root, args.dst)

    if not src_dir.exists():
        print(f"[ERROR] Source directory not found: {src_dir}", file=sys.stderr)
        return 1

    total_raw = 0
    total_out = 0
    converted = 0
    skipped = 0

    for src_file in sorted(src_dir.rglob("*")):
        if not src_file.is_file() or src_file.suffix.lower() not in SUPPORTED_EXTS:
            continue

        rel_path = src_file.relative_to(src_dir)
        category = rel_path.parts[0] if len(rel_path.parts) > 1 else ""
        cfg = CATEGORY_CONFIG.get(category, DEFAULT_CONFIG)
        dst_file = (dst_dir / rel_path).with_suffix(".webp")

        if (
            not args.force
            and dst_file.exists()
            and dst_file.stat().st_mtime >= src_file.stat().st_mtime
        ):
            skipped += 1
            continue

        raw_b, out_b, orig_sz, new_sz = optimize_single_image(
            src_file,
            dst_file,
            target_size=cfg["size"],
            quality=cfg["quality"],
        )
        total_raw += raw_b
        total_out += out_b
        converted += 1
        print(
            f"  [OK] {rel_path.as_posix()} -> {dst_file.relative_to(project_root).as_posix()} "
            f"({orig_sz[0]}x{orig_sz[1]} -> {new_sz[0]}x{new_sz[1]}, "
            f"{raw_b / 1024:.1f} KB -> {out_b / 1024:.1f} KB)"
        )

    print("-" * 64)
    if converted > 0:
        ratio = (1 - total_out / total_raw) * 100 if total_raw else 0.0
        print(
            f"Converted: {converted} file(s), Skipped: {skipped} | "
            f"Total: {total_raw / 1024:.1f} KB -> {total_out / 1024:.1f} KB (-{ratio:.1f}%)"
        )
    else:
        print(f"No files converted (Skipped: {skipped}).")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
