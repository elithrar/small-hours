"""Small Hours drawings. Set PYTHONPATH to Crayons v0.1.1's scripts/ directory.

Only needed when changing the art. All assets are drawn from paths with the same
wax renderer that ships Crayons' buttons and stickers.
"""

from math import cos, sin, radians
from pathlib import Path
import sys

from wax import Pad, ellipse, points, rotate, save_art, star

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "src" / "art"
ART.mkdir(exist_ok=True, parents=True)

INK = "#1a2240"
WHITE = "#fffef5"
PAPER = "#fffaf0"
BLUE = "#315fe5"
SKY = "#67b4ff"
VIOLET = "#9871ef"
YELLOW = "#ffcf21"
ORANGE = "#ff842d"
TEAL = "#37d7b0"
PINK = "#ff6377"


def save(p, name, scale=2):
    save_art(p.image(scale), ART / (name + ".webp"), quality=92, method=6)


def cheek(p, x, y, r, tilt=0):
    p.fill(ellipse(x, y, r, 0.72 * r, tilt), "#ff7770", gr=0.7, wash=0.3)
    p.outline(ellipse(x - r * .22, y - 1, r*.32, 0.7, tilt), "#ffcdad", 1.1, j=0.18)


def logo():
    p = Pad(232, 232, 332, 4)

    # The rising sun sits behind the inner rim of the moon.
    for i, angle in enumerate(range(-94, 27, 23)):
        x, y = cos(radians(angle)), sin(radians(angle))
        r = 71 + (i % 2)*6
        p.outline([(142+55*x, 87+55*y), (142+r*x, 87+r*y)], ORANGE, 8.1, j=.53)
        p.outline([(142+55*x, 86+55*y), (142+(r-1)*x, 87+r*y)], YELLOW, 5.2, j=.37)
    sun = ellipse(140, 87, 47, 46, -15)
    p.base(sun, "#fff8bd")
    p.fill(sun, YELLOW, gr=1.6, angle=-32, wash=1.25)
    p.fill("M91 79 Q140 155 191 83 L191 140 L89 146 Z", ORANGE, a=.72, clip=p.mask(sun))
    p.outline(sun, INK, 4.8, j=.74)
    p.outline("M111 67 Q118 56 131 54", WHITE, 4.8, j=.54)
    cheek(p, 116, 96, 8.2, -12)
    cheek(p, 163, 92, 8, -10)
    p.outline("M115 85 Q120 94 127 84", INK, 3.8, j=.27)
    p.outline("M150 82 Q157 91 162 81", INK, 3.8, j=.33)
    p.outline("M135 96 Q141 103 146 95", INK, 3.2, j=.24)

    moon = ("M108 25 C52 25 9 78 22 141 C34 205 113 235 171 194 "
            "Q199 174 208 136 Q210 123 200 130 "
            "C128 172 52 95 112 34 Q119 26 108 25 Z")
    p.base(moon, "#c9dbff")
    p.fill(moon, "#657ef7", gr=1.64, angle=-24, wash=1.7)
    m = p.mask(moon)
    p.fill("M20 76 C19 178 127 238 210 124 L220 231 L5 230 Z", "#404ccb",
           a=.96, gr=1.4, angle=-48, wash=1.4, clip=m)
    p.fill("M19 111 Q50 35 109 38 L115 13 L15 12 Z", SKY, clip=m)
    p.outline(moon, INK, 5.8, j=.78)
    p.outline("M38 88 Q46 62 70 50", "#d6eaff", 5, j=.5)
    p.outline("M34 103 L35 100", "#e4f5ff", 4.6)
    p.outline("M70 113 Q69 124 83 124", INK, 4.3, j=.25)
    p.outline("M117 147 Q118 161 131 156", INK, 4.4, j=.22)
    p.outline("M83 144 Q84 154 95 153", INK, 3.7, j=.22)
    cheek(p, 58, 132, 10, 37)
    cheek(p, 118, 173, 10, 15)
    for x,y,r,tilt in [(65,81,8,15), (77,177,8,-15), (165,164,11,17)]:
        p.base(star(x,y,r,angle=tilt,inner=.33,n=4), WHITE)
    for x,y in [(52,95),(49,151),(60,165),(103,182),(146,175),(155,186),(178,151)]:
        p.outline(ellipse(x,y,.75), WHITE, 2.3, j=.12)

    save(p, "dawn", 2.3)
    for file, size, inset in [
        ("apple-touch-icon",180,9),("icon-192",192,9),("icon-512",512,9),
        ("maskable-512",512,34),("favicon",48,4),
    ]:
        # The icon is opaque all the way to the square edges. The OS adds its mask.
        tile = Pad(p.w + 2 * inset, p.h + 2 * inset, 232, 4)
        tile.base([[0,0],[tile.w,0],[tile.w,tile.h],[0,tile.h]], PAPER)
        tile.fill([[0,0],[tile.w,0],[tile.w,tile.h],[0,tile.h]], "#efd8b1", a=.15, gr=2)
        tile.img[:, :, 3] = 1
        a = inset * 4
        section = tile.img[a:a+p.H, a:a+p.W]
        section[:, :, :3] = p.img[:, :, :3] + section[:, :, :3]*(1-p.img[:, :, 3:])
        save_art(tile.image(size/tile.w).convert("RGB"), ROOT / "public" / (file + ".png"),
                 optimize=True)


def cloud():
    p = Pad(222, 96, 142, 4)
    shape = ("M42 80 C-3 84 2 37 41 45 C45 16 71 10 91 25 C120 -9 161 17 159 44 "
             "C178 29 200 45 197 58 C220 55 222 80 197 80 Q112 83 42 80 Z")
    p.base(shape, WHITE)
    p.fill("M12 50 Q27 78 56 62 Q74 84 102 67 Q144 75 156 54 Q166 68 180 58 Q192 72 212 65 L218 88 L9 84 Z",
           "#9ed9ff", gr=1.3, angle=-12, wash=2.1, clip=p.mask(shape))
    p.outline(shape,"#4b6cbb",4,j=.72)
    p.outline("M48 51 Q48 36 60 32", "#8abbfc", 3.4)
    p.outline("M96 31 Q113 12 129 23", "#8abbfc", 3.6)
    save(p,"cloud")


def wordmark():
    # Pen skeletons; a narrow colored pass leaves a dark wax edge at each join.
    letters = [
        (18, 19, -5, ["M50 13 C42 -3 4 1 6 23 C7 41 55 38 52 63 C50 85 10 90 0 68"]),
        (94, 37, -4, ["M2 10 L1 61", "M2 25 C8 -1 31 1 30 22 L31 58", "M30 25 C40 -4 63 2 62 23 L61 60"]),
        (182, 36, 2, ["M40 19 C34 -5 0 2 2 33 C1 66 34 62 40 39", "M41 6 L42 56"]),
        (255, 10, -1, ["M4 6 L3 80"]),
        (289, 13, 1, ["M3 2 L3 76"]),
        (350, 10, 1, ["M2 4 L1 78","M52 3 L51 79","M2 41 L51 39"]),
        (429, 36, -1, [ellipse(23,31,22,25,9)]),
        (501, 38, 0, ["M1 8 L1 35 C-1 65 32 64 41 39", "M42 7 L42 58"]),
        (571, 40, 3, ["M1 5 L2 56","M2 29 Q8 3 30 6"]),
    ]
    # Raise the center of the baseline above the underline.
    p=Pad(720, 156, 301, 3)
    letters.append((632,46,4, ["M38 9 C25 -3 0 1 2 16 C2 29 43 25 41 42 C40 59 11 62 0 50"]))
    for i,(x,y,a,strokes) in enumerate(letters):
        paths=[rotate(points(d),a,x + (22 if i >= 5 else 0),y+9) for d in strokes]
        color = "#5a86fb" if i<5 else "#ffca16"
        weight = 24 if i in (0,5) else 22
        for d in paths:
            p.outline(d, INK, weight, j=.42, texture=.62, rough=.31)
        for d in paths:
            p.outline(d,"#c6d3ff" if i<5 else "#ffef98",weight-8,j=.27,texture=.38,rough=0)
            p.lay(p.mask(d, weight-8),color,1,1.35,wash=1.28,angle=-37)
    p.outline("M82 143 Q331 110 632 139", "#ff7857", 6.7, j=1,texture=1.25)
    p.outline("M105 147 Q376 117 623 143", "#ff9360", 3.2, j=1.15,texture=1.46)
    save(p,"wordmark",1.45)


def stickers():
    # A tilted milk bottle.
    p = Pad(124, 124, 53, 3)

    def bottle(path):
        return rotate(points(path)-[62,62], 24, 62, 62)

    neck = bottle("M39 37 Q40 26 50 23 L51 15 C49 1 74 1 72 15 L73 22 Q84 24 85 37 Z")
    p.obj(neck,"#ffb37e",5,INK)
    p.outline(bottle("M58 16 L59 12"), WHITE,3)
    body = bottle("M37 45 L87 45 Q98 55 93 68 Q89 79 93 94 Q99 115 78 116 L44 116 Q26 115 31 94 Q35 77 31 68 Q27 54 37 45 Z")
    p.obj(body,"#c8e7ff",0)
    p.fill(bottle("M25 77 Q49 81 66 65 Q85 50 103 52 L103 118 L22 118 Z"), "#fff2c5",
           gr=1.3, clip=p.mask(body))
    p.outline(bottle("M33 77 Q51 81 69 63 Q79 55 94 54"),"#d29541",3,j=.41)
    p.outline(bottle("M83 75 L84 102 Q80 108 60 107"),"#fbcc7c",5.5,texture=1.4)
    p.outline(body,INK,5.2,j=.67)
    for y,w in [(59,8),(71,13),(83,8),(95,13)]:
        p.outline(bottle([[34,y],[34+w,y]]),INK,3.3,j=.4)
    p.obj(bottle("M66 95 C39 81 57 67 65 78 C72 63 95 73 66 95 Z"), PINK,3.3,INK)
    p.obj(bottle("M34 32 Q24 33 28 48 Q28 51 35 51 L91 51 Q98 51 97 40 Q98 31 92 32 Z"),SKY,4.6,INK)
    for x in (44,54,64,74,84):
        p.outline(bottle([[x,38],[x,44]]), "#1956b8",2.7,j=.3)
    save(p,"feed",1.65)

    p=Pad(124,124,65,3)
    shape="M9 29 Q7 19 23 25 Q60 32 102 23 C118 20 117 33 115 49 C114 81 92 103 72 103 L49 103 C24 100 8 70 9 29 Z"
    p.base(shape, WHITE)
    p.fill("M6 45 Q35 51 52 94 L99 94 Q114 69 111 53 L122 51 L118 116 L10 108 Z",
           "#a6d8ee",clip=p.mask(shape))
    p.fill("M6 19 L120 19 L118 41 Q65 51 7 42 Z", TEAL, clip=p.mask(shape))
    p.outline(shape,INK,5)
    p.outline("M14 43 Q57 51 112 41", INK,4)
    p.outline("M12 65 Q36 63 41 100",INK,4.3)
    p.outline("M83 100 Q90 63 112 64",INK,4.3)
    p.obj("M9 38 L30 40 Q38 40 36 50 Q36 58 30 57 L10 55 Z",TEAL,4.4,INK)
    p.obj("M114 37 L92 39 Q85 39 88 50 Q88 57 93 56 L113 54 Z",TEAL,4.4,INK)
    p.obj("M62 88 C19 62 52 46 61 62 C74 42 103 62 62 88 Z", "#ff8395",4,INK)
    p.outline("M49 66 Q50 61 54 63",WHITE,2.5,j=.15)
    save(p,"change",1.65)

    p=Pad(124,124,25,3)
    p.outline("M86 111 C62 107 107 94 85 91 C68 88 42 111 36 100 C30 90 61 79 38 85 Q28 86 9 102",
              "#7644cf",7,j=.85,texture=1.43)
    crayon="M31 73 L28 87 L49 84 L110 33 Q115 22 96 10 Q91 6 84 13 L30 61 Z"
    p.obj(crayon, VIOLET,4.8,INK)
    p.obj("M41 51 L77 19 Q94 20 101 40 L65 71 Q60 55 41 51 Z","#d3b0ff",4.2,INK)
    p.outline("M52 47 L65 46 L63 35 L77 35 L76 27", "#693bb0",4.1)
    p.outline("M33 62 Q47 59 54 79",INK,3.9)
    p.outline("M37 66 L44 72",WHITE,3.9)
    p.outline("M84 20 Q91 21 94 27",WHITE,3)
    p.obj(star(25,26,14,angle=11,inner=.29,n=4), YELLOW,3.2,INK)
    p.outline("M105 66 L104 77",ORANGE,4)
    p.outline("M99 71 L111 71",ORANGE,4)
    save(p,"note",1.65)


def portraits():
    # Compose faces on a contact sheet. Store only the chosen cell number.
    skins = ["#ffddbb","#f6bd86","#cf875b","#965339","#753e34"]
    colors = ["#272030","#84442b","#f7b73c","#cc502b","#bab7bf","#693e94"]
    shirts = [SKY,YELLOW,PINK,TEAL,VIOLET,ORANGE]
    styles = [
        # complexion, hair color, cut, glasses, beard
        (1,1,0,0,1),(3,0,2,0,0),(0,2,1,0,0),(2,0,3,1,0),(1,0,4,0,0),(4,0,0,0,0),
        (0,3,2,0,0),(2,1,1,0,1),(3,0,5,0,1),(0,0,3,0,0),(1,4,4,1,0),(2,5,2,0,0),
        (3,0,1,1,0),(1,1,3,0,0),(0,4,0,0,1),(1,2,0,1,0),(4,0,4,0,0),(2,0,5,0,0),
        (2,0,2,0,0),(0,1,5,1,1),(4,0,1,1,1),(1,3,4,1,0),(2,4,3,0,0),(0,5,0,0,0),
    ]
    fringes=[
        "M21 50 Q11 26 26 24 Q19 11 41 15 Q52 5 71 13 Q90 8 87 23 Q99 28 90 50 L81 46 L78 32 Q61 43 33 34 L30 47 Z",
        "M21 48 C6 13 43 19 45 7 Q49 8 52 13 Q69 4 74 13 Q98 21 90 50 L80 37 L69 30 Q56 42 31 36 L27 48 Z",
        "M20 50 Q5 36 21 29 Q19 12 37 17 Q41 2 56 13 Q70 1 77 17 Q95 10 95 33 Q104 42 88 49 L77 33 Q70 42 60 33 Q47 45 39 34 Z",
        "M19 48 C10 15 47 4 62 14 Q97 10 92 49 Q72 44 65 28 Q42 50 19 48 Z",
    ]
    atlas=Pad(6*112,4*112,121,3)
    for i,(tone,shade,cut,glasses,beard) in enumerate(styles):
        p=Pad(112,112,10+i*13,3)
        skin=skins[tone]
        hair=colors[shade]
        if cut in (2,3,4):
            p.obj("M16 49 Q12 16 51 15 Q99 12 95 52 L101 80 Q100 94 56 95 Q13 98 10 80 Z",
                  hair,4,INK,gr=.72)
        if cut==4:
            p.obj(ellipse(79,20,17),hair,4,INK,gr=.68)
        if cut==2:
            for j in range(8):
                a=radians(151+34*j)
                p.obj(ellipse(55+36*cos(a),53+32*sin(a),15+(j%2)*2),hair,3.5,INK,gr=.7)
        p.obj("M22 99 Q24 81 49 80 L63 80 Q88 81 91 99 Q60 116 22 99 Z", shirts[i%6],4,INK)
        p.obj(ellipse(56,83,12,10),skin,3,INK,gr=.48)
        for x in (22,90):
            p.obj(ellipse(x,58,9,10),skin,3.7,INK,gr=.6)
        face="M23 49 C23 24 37 17 57 17 C82 17 91 32 89 56 Q88 87 56 87 C32 87 22 70 23 49 Z"
        p.base(face,skin)
        p.fill(face,"#ffe1af",a=.19,gr=1.25)
        p.outline(face,INK,4,j=.45)
        if beard:
            p.obj("M25 56 Q28 70 42 68 Q57 62 71 68 Q86 69 87 55 C90 96 20 102 25 56 Z",
                  hair,3.3,INK,gr=.74)
        for x in (41,71):
            if not beard:
                p.fill(ellipse(x+(5 if x>50 else -5),65,6,4),PINK,a=.66)
            p.base(ellipse(x,55,2.8,4.7),INK)
            p.base(ellipse(x+.7,53,.8,1),WHITE)
            if glasses:
                p.outline(ellipse(x,55,12,10),INK,3.1,j=.17)
            elif cut==5:
                p.outline([[x-5,46],[x+4,45]],hair,2.8,j=.24)
        if glasses:
            p.outline("M53 54 Q56 52 59 54",INK,2.9,j=.12)
        smile=WHITE if (beard and shade!=4) or (tone>=3 and not beard) else INK
        p.outline("M49 69 Q54 76 63 69",smile,3.2,j=.21)
        if cut<5:
            p.obj(fringes[min(cut,3)],hair,4,INK,gr=.72)
            p.outline("M32 28 Q36 22 43 22",WHITE,2.5,a=.44)
        else:
            p.outline("M36 32 Q40 26 48 26",WHITE,3.7,a=.76)
        x,y=i%6*p.W,i//6*p.H
        atlas.img[y:y+p.H,x:x+p.W]=p.img
    save(atlas,"avatars",1)


if __name__ == "__main__":
    for draw in (portraits, stickers, logo, cloud, wordmark):
        if len(sys.argv) == 1 or draw.__name__ in sys.argv:
            draw()
