"""Generate the original Kuzavinis open-book icon (optional Pillow tool)."""
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).parent / "assets"
out.mkdir(exist_ok=True)
def icon(size, maskable=False):
    # Draw at 4x resolution for smooth contours; keep foreground inside
    # maskable safe zone (central circle, radius 40% of canvas).
    n = 2048
    bg = "#78003f"
    im = Image.new("RGB", (n, n), bg)
    d = ImageDraw.Draw(im)
    scale = .84 if maskable else 1.0
    def p(x,y):
        return (round((.5+(x-.5)*scale)*n),round((.5+(y-.5)*scale)*n))
    def path(points, color, width):
        d.line([p(*t) for t in points],fill=color,width=round(width*n*scale),joint="curve")
    ivory="#fff8ee"
    rose="#eab6ce"
    # Two book pages follow a central spine. The cover and page rules are
    # original geometry, not university branding.
    left=[(.50,.68),(.44,.636),(.37,.617),(.30,.617),(.23,.64),(.23,.34),(.30,.317),(.37,.317),(.44,.337),(.50,.38)]
    right=[(.50,.68),(.56,.636),(.63,.617),(.70,.617),(.77,.64),(.77,.34),(.70,.317),(.63,.317),(.56,.337),(.50,.38)]
    d.polygon([p(*t) for t in left],fill=ivory)
    d.polygon([p(*t) for t in right],fill=ivory)
    path([(.50,.38),(.50,.68)],bg,.018)
    for x in [.29,.56]:
        for y in [.408,.477,.546]:
            path([(x,y),(x+.065,y-.01),(x+.125,y+.012)],bg,.018)
    path([(.21,.368),(.19,.37),(.19,.694),(.30,.669),(.40,.681),(.50,.73),(.60,.681),(.70,.669),(.81,.694),(.81,.37),(.79,.368)],rose,.018)
    return im.resize((size,size),Image.Resampling.LANCZOS)
for name,size,maskable in [('icon-192.png',192,False),('icon-512.png',512,False),('icon-maskable-512.png',512,True),('apple-touch-icon.png',180,False)]:
    icon(size,maskable).save(out/name,optimize=True)
