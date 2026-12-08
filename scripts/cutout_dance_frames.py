from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def cutout(
    source: Path,
    target: Path,
    erosion_size: int = 3,
    edge_style: str = "right",
) -> None:
    image = Image.open(source).convert("RGB")
    rgb = np.asarray(image).astype(np.int16)
    maximum = rgb.max(axis=2)
    minimum = rgb.min(axis=2)
    spread = maximum - minimum
    brightness = rgb.mean(axis=2)

    # The studio backdrop is near-neutral and bright. The cream belly and
    # yellow body retain a warm channel spread, while the gray hand and pupil
    # remain dark enough to stay in the foreground.
    background = (spread < 16) & (brightness > 142)
    foreground = np.where(background, 0, 255).astype(np.uint8)

    mask = Image.fromarray(foreground, "L")
    width, height = mask.size
    if edge_style == "pair":
        selected = mask
    else:
        # Erode just enough to break hairline bridges to neighboring dancers,
        # then keep only the component around the selected dancer's torso.
        eroded = mask.filter(ImageFilter.MinFilter(erosion_size))
        selected = eroded.copy()
        seed = None
        for y in (230, 300, 390, 180):
            for x in (width // 2, width // 2 - 22, width // 2 + 22):
                if selected.getpixel((x, y)) > 0:
                    seed = (x, y)
                    break
            if seed:
                break
        if seed is None:
            selected = mask
        else:
            ImageDraw.floodfill(selected, seed, 128, thresh=0)
            selected = Image.fromarray(
                np.where(np.asarray(selected) == 128, 255, 0).astype(np.uint8),
                "L",
            )
            selected = selected.filter(ImageFilter.MaxFilter(erosion_size))

    selected_array = np.asarray(selected) > 0
    selected = Image.fromarray(
        np.where(selected_array, 255, 0).astype(np.uint8),
        "L",
    ).filter(ImageFilter.MinFilter(3))
    selected_array = np.asarray(selected) > 0
    alpha_array = np.where(selected_array & ~background, 255, 0).astype(np.uint8)

    # Fade the crop's side edges so the neighboring dancers disappear without
    # cropping the central dancer's hand gestures.
    edge = np.ones(width, dtype=np.float32)
    if edge_style == "pair":
        edge[:4] = 0.0
        edge[4:10] = np.linspace(0.0, 1.0, 6, dtype=np.float32)
        edge[-3:] = np.linspace(1.0, 0.0, 3, dtype=np.float32)
    else:
        edge[:18] = 0.0
        edge[18:34] = np.linspace(0.0, 1.0, 16, dtype=np.float32)
        edge[-6:] = np.linspace(1.0, 0.0, 6, dtype=np.float32)
    alpha_array = (alpha_array.astype(np.float32) * edge[None, :]).astype(np.uint8)

    alpha = Image.fromarray(alpha_array, "L").filter(ImageFilter.GaussianBlur(0.55))
    alpha = alpha.point(lambda value: 0 if value < 5 else min(255, round(value * 1.04)))
    result = image.convert("RGBA")
    result.putalpha(alpha)
    result.save(target, optimize=True)


def main() -> None:
    if len(sys.argv) not in (3, 4, 5):
        raise SystemExit(
            "usage: cutout_dance_frames.py INPUT_DIR OUTPUT_DIR [EROSION_SIZE] [EDGE_STYLE]"
        )
    source_dir = Path(sys.argv[1])
    target_dir = Path(sys.argv[2])
    erosion_size = int(sys.argv[3]) if len(sys.argv) == 4 else 3
    edge_style = sys.argv[4] if len(sys.argv) == 5 else "right"
    target_dir.mkdir(parents=True, exist_ok=True)
    frames = sorted(source_dir.glob("frame-*.png"))
    if not frames:
        raise SystemExit(f"no PNG frames found in {source_dir}")
    for index, source in enumerate(frames):
        cutout(source, target_dir / f"frame-{index:03d}.png", erosion_size, edge_style)
    print(f"processed {len(frames)} frames into {target_dir}")


if __name__ == "__main__":
    main()
