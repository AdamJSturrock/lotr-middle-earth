"""The wind dial, a ruined hilltop watch with a surviving north arcade."""

from math import cos, pi, sin, tan
from random import Random


def build(k):
    rng = Random(71423)
    pick, vary = rng.choice, rng.uniform
    rock = (0x595953, 0x64635A, 0x515658, 0x706C60)
    ashlar = (0x88877B, 0x999683, 0x787C77, 0xA29B87, 0x83847D)
    trim = (0xC1B697, 0xAFA68F, 0xCFC3A6)
    moss = (0x818348, 0x999655, 0x696F41)
    turf = (0x5A633B, 0x686D40, 0x737644, 0x84804A)
    slate, bronze = 0x343F42, 0xB79051
    floor = 2.0

    def radial(a, r, z, offset=0):
        return (r * sin(a) + offset * cos(a), r * cos(a) - offset * sin(a), z)

    def block(a, r, z, w, d, h, color, offset=0):
        k.box(radial(a, r, z + h / 2, offset), (w, d, h), color, -a)

    # A battered plinth and two distinct lines of coursed, breached masonry.
    k.tower((0, 0, 0), 23.6, 22.1, 1.7, rock[0], 48)
    k.tower((0, 0, 1.68), 22.2, 21.9, .32, 0x756F60, 48)

    def ring(radius, base, count, depth, heights):
        step = 2 * pi / count
        for i in range(count):
            a = i * step
            levels = heights[i * len(heights) // count]
            if not levels:
                continue
            levels = max(1, levels + pick((-1, 0, 0, 0, 1)))
            for j in range(levels):
                angle = a + (j % 2) * step * .31
                r = radius + vary(-.09, .09)
                d = depth + (.48 if not j else 0) + vary(-.11, .11)
                w = 2 * r * tan(step / 2)
                z = base + j * .88
                h = .89 if j < levels - 1 else vary(.41, .98)
                block(angle, r, z, w, d, h, pick(rock if not j else ashlar))
                if j == levels - 1 and rng.random() < .46:
                    block(angle, r - .22, z + h - .04, w * vary(.3, .85),
                          d * .65, .12, pick(moss), vary(-.2, .2))

    ring(32, 0, 72, 2.45, [
        2, 3, 0, 1, 3, 5, 4, 2, 0, 1, 2, 0,
        0, 1, 2, 3, 1, 0, 3, 5, 3, 2, 0, 1])
    ring(18, floor, 48, 3.1, [
        0, 0, 0, 0, 1, 3, 6, 4, 2, 1, 2, 0,
        0, 3, 2, 0, 2, 5, 7, 4, 0, 0, 0, 0])
    for i in (1, 5, 6, 10, 14, 18, 19, 21):
        a = (i + .45) * pi / 12
        for j in range(3):
            block(a, 33.8 - .3 * j, .71 * j, 3.3 - .4 * j,
                  4.4 - .75 * j, .72, pick(rock))

    # Faceted pier shafts, moulded imposts and projecting vertical ribs.
    bay = pi / 6
    spring = 10.5
    for i, courses in enumerate((4, 8, 8, 8, 8, 8, 2), -3):
        a = i * bay
        block(a, 18, floor, 4.5, 4.8, .64, pick(rock))
        block(a, 18, 2.64, 3.96, 4.24, .46, pick(trim))
        for j in range(courses):
            block(a, 18, 3.1 + j * .85, 3.16, 3.55, .85, pick(ashlar))
        top = 3.1 + courses * .85
        for side in (-1, 1):
            for x in (-1.03, 1.03):
                block(a, 18 + side * 1.8, 3.1, .46, .52, top - 3.1, pick(trim), x)
            block(a, 18 + side * 1.78, 3.38, .51, .12, top - 3.66, slate)
        if courses == 8:
            block(a, 18, 9.9, 3.65, 4.05, .32, slate)
            block(a, 18, 10.22, 4.1, 4.46, .28, pick(trim))
        else:
            block(a, 18, top, 1.9, 3.25, .52, pick(ashlar), -.48)

    # Each voussoir is a closed wedge in the vertical plane of a bay chord.
    # Leave the two outermost spans snapped off at different angles.
    chord = 18 * cos(bay / 2)
    for i, (start, end) in enumerate(((0, 4), (0, 13), (0, 13),
                                      (0, 13), (8, 13), (11, 13)), -3):
        a = (i + .5) * bay
        for j in range(start, end):
            key = j == 6
            lo, hi = j * pi / 13, (j + 1) * pi / 13
            for inner, outer, depth, color in (
                (2.95, 4.56, 1.58, pick(ashlar)),
                (2.65 if key else 2.85, 3.34, 1.81, bronze if key else pick(trim)),
                (4.44, 5.04 if key else 4.81, 1.73, pick(trim)),
            ):
                ends = []
                for side in (-depth, depth):
                    quad = [radial(a, chord + side, spring + r * sin(t), r * cos(t))
                            for r, t in ((inner, lo), (outer, lo), (outer, hi), (inner, hi))]
                    k.face(quad if side < 0 else quad[::-1], color)
                    ends.append(quad)
                front, back = ends
                for n in range(4):
                    k.face([front[n - 1], back[n - 1], back[n], front[n]], color)

    # Remnants of the parapet rise above the western pier.
    for i, height in ((-2, 3), (-1, 7), (0, 4), (1, 2)):
        a = i * bay
        for j in range(height):
            w = 3.3 - .27 * j
            block(a, 18, spring + j, w, 3.4, 1, pick(ashlar), -.09 * j)
        block(a, 18, spring + height, w * .65, 2.7, .37, pick(moss), -.42)

    # Broken approach flags and stairs, rising into an eight-point wind dial.
    for j in range(10):
        y = -29.4 + j * .81
        for x in (-3, 0, 3):
            h = (j + 1) * .2
            k.box((x, y, h / 2), (vary(2.89, 3), .84, h), pick(ashlar))
        if j % 2 == 0:
            for x in (-5, 5):
                k.box((x, y + .4, (h + .56) / 2), (1.08, 1.65, h + .56), pick(rock))
    for j in range(11):
        y = -30.6 - 1.85 * j
        for x in (-2.3, 0, 2.3):
            if rng.random() > .035 * j:
                k.box((x + .028 * j ** 2, y, .06), (vary(1.6, 2.29), 1.7, .12),
                      pick(rock), vary(-.12, .12))
    k.tower((0, 0, floor), 10, 9.8, .17, slate, 32)
    for i in range(32):
        block(i * pi / 16, 9.46, 2.1, 1.8, .84, .18, pick(ashlar))
    for i in range(8):
        a = i * pi / 4
        tip = radial(a, 8.9 if i % 2 == 0 else 6.1, 2.175)
        for s, color in ((-1, bronze), (1, trim[2])):
            k.face([(0, 0, 2.175), radial(a, 2.4, 2.175, 1.05 * s), tip], color)
    k.tower((0, 0, 2.17), 1.75, 1.45, .5, rock[1], 8)
    k.tower((0, 0, 2.67), 1.25, 1.15, .14, bronze, 8)

    # Wind-scoured turf, scree fans at the breaches and thorn scrub.
    for _ in range(62):
        a, r = vary(-pi, pi), vary(25, 46)
        if cos(a) < 0 and abs(sin(a) * r) < 8:
            continue
        size = vary(1.6, 5.4)
        k.tower(radial(a, r, 0), size, size * .66, vary(.16, .55), pick(turf), 7, a)
    for a, r, z in ((-2.4, 29, 0), (1.19, 36, 0), (-1.08, 33, 0), (.4, 26, 0),
                    (2.67, 34, 0), (-1.78, 15, floor), (1.28, 15, floor), (-.6, 14, floor)):
        for _ in range(20):
            t, dist = vary(0, 2 * pi), vary(.2, 4.9)
            x, y, _ = radial(a, r, z)
            p = (x + dist * sin(t), y + dist * cos(t), z)
            size = vary(.39, 1.85) * (1.2 - .12 * dist)
            k.tower(p, size, size * vary(.35, .87), size * vary(.45, 1.26),
                    pick(rock + ashlar), pick((4, 5, 6)), t)
    for _ in range(27):
        a, r = vary(-pi, pi), vary(26, 48)
        x, y, _ = radial(a, r, 0)
        if y < 0 and abs(x) < 7:
            continue
        for j in range(4):
            t, h = a + j * 1.67, vary(1.2, 3.3)
            fork = (x + .29 * h * sin(t), y + .29 * h * cos(t), .55 * h)
            k.beam((x, y, 0), fork, .18, 0x473B32)
            for b in (t - .78, t + .64):
                k.beam(fork, (fork[0] + .36 * h * sin(b), fork[1] + .36 * h * cos(b),
                              h * vary(.78, 1.12)), .092, 0x6B523B)
