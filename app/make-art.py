# 畫畫樂園 App：產生 App 圖示（1024×1024、不能有透明）與開機畫面（2732×2732 ×3），取代 Capacitor 預設的藍色 logo。
# 素材：網頁版首頁的吉祥物 IMAGE/draw/ui/mascot.png（GPT 生成，600×600）。之後要換更精緻的圖示，換掉這支產生的 PNG 即可。
# 用法（repo 根目錄）：python app/make-art.py
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

sys.stdout.reconfigure(encoding="utf-8")   # Windows 終端機預設 cp950，印不出 ✅

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "app/ios/App/App/Assets.xcassets"
mascot = Image.open(ROOT / "IMAGE/draw/ui/mascot.png").convert("RGBA")


def gradient(size, top, bottom):
    """上下漸層（RGB）"""
    im = Image.new("RGB", (1, 256))
    for y in range(256):
        t = y / 255
        im.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return im.resize(size, Image.BICUBIC)


def paste_center(bg, fg, width, dy=0):
    h = round(fg.height * width / fg.width)
    f = fg.resize((width, h), Image.LANCZOS)
    # 柔和陰影，讓吉祥物在亮色底上浮起來
    sh = Image.new("RGBA", f.size, (0, 0, 0, 0))
    sh.putalpha(f.getchannel("A").point(lambda a: a * 0.22))
    sh = sh.filter(ImageFilter.GaussianBlur(width // 40))
    x, y = (bg.width - width) // 2, (bg.height - h) // 2 + dy
    bg.paste(sh, (x, y + width // 30), sh)
    bg.paste(f, (x, y), f)


# App 圖示：暖黃漸層＋吉祥物（App Store 規定 1024×1024、RGB 無透明）
icon = gradient((1024, 1024), (255, 226, 120), (255, 171, 64)).convert("RGBA")
dots = Image.new("RGBA", icon.size, (0, 0, 0, 0))   # 半透明白點要畫在另一層再疊上去（直接畫會變實心白）
d = ImageDraw.Draw(dots)
for cx, cy, r, c in [(150, 170, 70, (255, 255, 255, 90)), (880, 260, 46, (255, 255, 255, 80)), (860, 860, 90, (255, 255, 255, 60))]:
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=c)
icon = Image.alpha_composite(icon, dots)
paste_center(icon, mascot, 860, dy=10)
icon.convert("RGB").save(ASSETS / "AppIcon.appiconset/AppIcon-512@2x.png", optimize=True)

# 開機畫面：跟遊戲同一個米色底（#fff4e0）＋中間吉祥物；storyboard 用 aspect fill，四周會被裁掉，所以東西只放中間
splash = Image.new("RGBA", (2732, 2732), (255, 244, 224, 255))
paste_center(splash, mascot, 760)
for name in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]:
    splash.convert("RGB").save(ASSETS / "Splash.imageset" / name, optimize=True)
print("✅ 圖示與開機畫面完成")
