"""Turn any 5+ photos into web-ready hero images (WebP, two sizes each).
Usage:
    pip install pillow
    python tools/make_hero_images.py path/to/originals
Writes frontend/public/media/hero-1-900.webp, hero-1-1600.webp ... hero-5-*.webp (about 40-250 KB each)."""
import sys
from pathlib import Path
from PIL import Image, ImageOps

src = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / "frontend" / "public" / "media"
out.mkdir(parents=True, exist_ok=True)
files = sorted(f for f in src.iterdir() if f.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"})[:5]
for n, f in enumerate(files, 1):
    im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
    if im.width < 1600:
        print(f"warning: {f.name} is only {im.width}px wide, may look soft")
    for w in (900, 1600):
        v = im.copy()
        v.thumbnail((w, 99999), Image.LANCZOS)
        v.save(out / f"hero-{n}-{w}.webp", quality=68, method=6)
    print(f"hero-{n}-900/1600.webp <- {f.name}")
