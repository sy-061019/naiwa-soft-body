from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter


SOURCES = [
    Path(r"D:\wechat\xwechat_files\wxid_mphlm7yx75rz22_7bc8\temp\RWTemp\2026-11\316cbc8c51be0f36bc7fe6e3ca260714\f32f96fab295c89ff490217b05dc416a.jpg"),
    Path(r"D:\wechat\xwechat_files\wxid_mphlm7yx75rz22_7bc8\temp\RWTemp\2026-11\316cbc8c51be0f36bc7fe6e3ca260714\fc51fcdf718549c740d2abe7673bd2a2.jpg"),
    Path(r"D:\wechat\xwechat_files\wxid_mphlm7yx75rz22_7bc8\temp\RWTemp\2026-11\316cbc8c51be0f36bc7fe6e3ca260714\d596ea2cd848684114a6de3a2f948bd4.jpg"),
    Path(r"D:\wechat\xwechat_files\wxid_mphlm7yx75rz22_7bc8\temp\RWTemp\2026-11\316cbc8c51be0f36bc7fe6e3ca260714\44f33ebc6c98b5580d33bf0f10cc808e.jpg"),
]


def cutout(source: Path, target: Path) -> None:
    image = Image.open(source).convert("RGB")
    rgb = image.load()
    width, height = image.size
    near_white = bytearray(width * height)

    for y in range(height):
        for x in range(width):
            r, g, b = rgb[x, y]
            if min(r, g, b) > 205 and max(r, g, b) - min(r, g, b) < 50:
                near_white[y * width + x] = 1

    background = bytearray(width * height)
    queue: deque[int] = deque()
    for x in range(width):
        for index in (x, (height - 1) * width + x):
            if near_white[index] and not background[index]:
                background[index] = 1
                queue.append(index)
    for y in range(height):
        for index in (y * width, y * width + width - 1):
            if near_white[index] and not background[index]:
                background[index] = 1
                queue.append(index)

    while queue:
        index = queue.popleft()
        x, y = index % width, index // width
        if x > 0:
            neighbor = index - 1
            if near_white[neighbor] and not background[neighbor]:
                background[neighbor] = 1
                queue.append(neighbor)
        if x + 1 < width:
            neighbor = index + 1
            if near_white[neighbor] and not background[neighbor]:
                background[neighbor] = 1
                queue.append(neighbor)
        if y > 0:
            neighbor = index - width
            if near_white[neighbor] and not background[neighbor]:
                background[neighbor] = 1
                queue.append(neighbor)
        if y + 1 < height:
            neighbor = index + width
            if near_white[neighbor] and not background[neighbor]:
                background[neighbor] = 1
                queue.append(neighbor)

    alpha = Image.frombytes(
        "L",
        image.size,
        bytes(0 if is_background else 255 for is_background in background),
    )
    alpha_pixels = alpha.load()
    for y in range(height):
        for x in range(width):
            r, g, b = rgb[x, y]
            if max(r, g, b) - min(r, g, b) < 26 and min(r, g, b) > 132:
                alpha_pixels[x, y] = 0

    alpha = alpha.filter(ImageFilter.MinFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.65))
    alpha = alpha.point(lambda value: 0 if value < 8 else 255)
    result = image.convert("RGBA")
    result.putalpha(alpha)
    box = alpha.getbbox()
    if box:
        result = result.crop(box)

    max_side = 360
    scale = min(1.0, max_side / max(result.size))
    if scale < 1.0:
        result = result.resize(
            (round(result.width * scale), round(result.height * scale)),
            Image.Resampling.LANCZOS,
        )
    target.parent.mkdir(parents=True, exist_ok=True)
    result.save(target, format="WEBP", quality=90, method=6)
    print(f"{target.name}: {result.width}x{result.height}, {target.stat().st_size} bytes")


if __name__ == "__main__":
    output = Path(__file__).resolve().parents[1] / "assets" / "ambient"
    for index, source in enumerate(SOURCES, start=1):
        cutout(source, output / f"naiwa-ambient-{index:02d}.webp")
