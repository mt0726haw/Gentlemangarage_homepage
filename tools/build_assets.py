"""Builds the optimized WebP asset set from the original images in /images.

All three hero frames are derived from ONE source photograph
(images/garage_oldtimer.jpg), so they are pixel-identical in geometry and
overlay perfectly when cross-faded. Run:  python3 tools/build_assets.py
"""
import os, subprocess
import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "images")
OUT = os.path.join(ROOT, "assets", "images")

# Landscape crop of the portrait source used for wide viewports (x, y, w, h).
WIDE_CROP = (0, 430, 1024, 640)


def save(img_bgr, rel, width=None, q=82):
    path = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im = Image.fromarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB))
    if width and im.width != width:
        h = round(im.height * width / im.width)
        im = im.resize((width, h), Image.LANCZOS)
    im.save(path, "WEBP", quality=q, method=6)
    print(f"{rel:55s} {im.size[0]}x{im.size[1]}  {os.path.getsize(path)//1024} KB")


def sharpen(img, amount=0.35, sigma=1.2):
    blur = cv2.GaussianBlur(img, (0, 0), sigma)
    return cv2.addWeighted(img, 1 + amount, blur, -amount, 0)


def upscale(img, width):
    h = round(img.shape[0] * width / img.shape[1])
    return sharpen(cv2.resize(img, (width, h), interpolation=cv2.INTER_LANCZOS4))


def curve(img, gamma, gain):
    lut = np.clip(((np.arange(256) / 255.0) ** gamma) * gain * 255, 0, 255).astype(np.uint8)
    return cv2.LUT(img, lut)


def hero_frames():
    src = cv2.imread(os.path.join(SRC, "garage_oldtimer.jpg"))
    h, w = src.shape[:2]
    hsv = cv2.cvtColor(src, cv2.COLOR_BGR2HSV)
    lum = hsv[..., 2].astype(np.float32) / 255.0

    # Lamp mask: bright pixels inside the region of the car's front lamps.
    region = np.zeros((h, w), np.float32)
    region[690:950, 200:660] = 1.0
    lamps = ((lum > 0.62).astype(np.float32) * region)
    lamps = cv2.dilate(lamps, np.ones((5, 5), np.uint8))
    lamp_core = cv2.GaussianBlur(lamps, (0, 0), 6)
    lamp_glow = cv2.GaussianBlur(lamps, (0, 0), 60)
    lamp_glow = np.clip(lamp_glow / max(lamp_glow.max(), 1e-6), 0, 1)

    f = src.astype(np.float32)

    # 03 — full reveal: the original, gently graded (warm, a touch of contrast).
    reveal = curve(src, 0.96, 1.04)

    # 02 — headlights on, garage still in darkness.
    factor = 0.16 + 0.84 * np.clip(lamp_core * 1.4 + lamp_glow ** 0.9 * 0.55, 0, 1)
    head = np.clip(f * factor[..., None], 0, 255).astype(np.uint8)
    head = curve(head, 1.15, 1.0)

    # 01 — silhouette: lamps off, only rim highlights survive.
    off = f * (1 - 0.88 * np.clip(lamp_core * 1.6, 0, 1))[..., None]
    sil = curve(np.clip(off, 0, 255).astype(np.uint8), 2.5, 0.78)
    warm = np.array([0.80, 0.92, 1.08], np.float32)  # BGR tint towards amber
    sil = np.clip(sil.astype(np.float32) * warm, 0, 255).astype(np.uint8)

    x, y, cw, ch = WIDE_CROP
    # Dark frames get a higher quality setting: low-light gradients band easily.
    for name, img, q in (("01-dark-silhouette", sil, 92), ("02-headlights", head, 88), ("03-garage-reveal", reveal, 80)):
        img = cv2.bilateralFilter(img, 5, 12, 5) if q > 85 else img
        wide = img[y:y + ch, x:x + cw]
        save(upscale(wide, 1920), f"hero/{name}.webp", q=q)
        save(upscale(wide, 1920), f"hero/{name}-1280.webp", width=1280, q=q)
        save(img, f"hero/{name}-portrait.webp", width=900, q=q - 2)


def details():
    chrome = cv2.imread(os.path.join(SRC, "mobile_final_clean.jpg"))
    chrome = chrome[0:1400]  # trim UI remnants at the very bottom edge
    save(chrome, "details/04-chrome.webp", q=80)
    save(chrome, "details/04-chrome-600.webp", width=600, q=78)
    wide = chrome[560:1220, 0:828]  # landscape detail of grille & lamp
    save(upscale(wide, 1600), "details/04-chrome-wide.webp", q=80)

    src = cv2.imread(os.path.join(SRC, "garage_oldtimer.jpg"))
    save(src[640:1040, 180:720], "details/grille.webp", q=82)
    save(src[680:860, 200:380], "details/headlamp.webp", width=360, q=82)
    save(src[520:1100, 0:1024], "details/profile.webp", q=82)


def technology():
    src = cv2.imread(os.path.join(SRC, "hero-garage.jpg.PNG"))
    crop = src[90:1024, 520:1536]
    save(crop, "technology/06-digital-twin.webp", q=80)
    save(crop, "technology/06-digital-twin-720.webp", width=720, q=78)


def experience():
    jobs = {
        "07-vineyard": ("wine_tour_oldtimer.jpg", None),
        "08-automotive-event": ("wine_event_image2.jpg", None),
        "09-trunk-cellar": ("gallery-1.jpg.PNG", None),
        "10-wine-tasting": ("hero-3.PNG", None),
    }
    for name, (file, _) in jobs.items():
        img = cv2.imread(os.path.join(SRC, file))
        save(img, f"experience/{name}.webp", q=80)
        save(img, f"experience/{name}-640.webp", width=640, q=76)


def og_image():
    src = cv2.imread(os.path.join(SRC, "garage_oldtimer.jpg"))
    crop = src[500:1037, 0:1024]
    img = cv2.resize(crop, (1200, 630), interpolation=cv2.INTER_LANCZOS4)
    path = os.path.join(OUT, "og-image.jpg")
    cv2.imwrite(path, img, [cv2.IMWRITE_JPEG_QUALITY, 84])
    print("og-image.jpg", os.path.getsize(path) // 1024, "KB")


def video():
    out = os.path.join(ROOT, "assets", "video")
    os.makedirs(out, exist_ok=True)
    src = os.path.join(ROOT, "videos", "vine_collage.mp4")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-an", "-vf", "scale=960:-2",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", os.path.join(out, "vineyard-tour.mp4")], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.5", "-i", src, "-frames:v", "1",
                    "-vf", "scale=960:-2", os.path.join(out, "vineyard-tour-poster.jpg")], check=True)
    poster = Image.open(os.path.join(out, "vineyard-tour-poster.jpg"))
    poster.save(os.path.join(OUT, "experience", "vineyard-tour-poster.webp"), "WEBP", quality=78, method=6)
    os.remove(os.path.join(out, "vineyard-tour-poster.jpg"))
    print("video", os.path.getsize(os.path.join(out, "vineyard-tour.mp4")) // 1024, "KB")


if __name__ == "__main__":
    hero_frames(); details(); technology(); experience(); og_image(); video()
