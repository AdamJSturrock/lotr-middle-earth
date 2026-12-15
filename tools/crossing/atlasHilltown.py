"""The Sunfold, a timber hill-burgh on three shelves of weathered stone."""

from math import atan2, cos, pi, sin
from random import Random


def build(k):
    rng = Random(7341)
    oak, bark, pine = 0x643C26, 0x38251E, 0xA46337
    stone, ash, shadow = 0x71695B, 0xA69A7C, 0x211D20
    gold, honey, light = 0xF7BC40, 0xCB781D, 0xFFE48A
    road, verge = 0xC59B69, 0x94754E
    grass = (0x818B43, 0x879248, 0x90994C, 0x899345)
    rock = (0x766C57, 0x94866A, 0x5E5C4F, 0x837960, 0x66664F)
    step = pi / 32

    def polar(r, t, cy, z):
        return (r * sin(t), cy - r * cos(t), z)

    def strip(a, b, c, d, color):
        k.face([a, b, c], color)
        k.face([a, c, d], color)

    # The two bare passes have straight grades between their landings.
    def ring(radius, cy, z, rough=0, dz=0, opening=None):
        points = []
        for i in range(64):
            j = i if i < 32 else i - 64
            f = 0 if opening is not None and abs(j - opening) <= 1 else 1
            r = radius + f * rough * (sin(5*j*step) + rng.uniform(-1, 1))
            points.append(polar(r, j*step, cy, z + f*dz*rng.uniform(-1, 1)))
        return points + points[:1]

    def join(outer, inner, shades, opening=None):
        for i in range(64):
            a, b = outer[i:i+2]
            d, c = inner[i:i+2]
            if opening is not None and i in (opening % 64, (opening-1) % 64):
                # Keep just the central cart track bare on each sloping shelf.
                def mix(p, q):
                    return tuple((u+v)/2 for u, v in zip(p, q))
                m, n = mix(a, b), mix(d, c)
                left = i == opening % 64
                strip(a, m, n, d, road if left else verge)
                strip(m, b, c, n, verge if left else road)
            else:
                k.face([a, b, c], rng.choice(shades))
                k.face([a, c, d], rng.choice(shades))

    foot = ring(211, 0, 0, 4, opening=0)
    low = ring(193, 0, 8, 1, opening=0)
    join(foot, low, grass + rock, 0)
    for i in range(64):
        k.face([(0, 0, 0), foot[i+1], foot[i]], stone)
    lower, middle = ring(139, 12, 8, 2, opening=5), ring(113, 16, 23, 1, opening=5)
    upper, crown = ring(82, 24, 23, 1, opening=-5), ring(59, 33, 40, 1, opening=-5)
    join(low, lower, grass)
    join(middle, upper, grass)
    for base, top, opening in ((lower, middle, 5), (upper, crown, -5)):
        ledge = []
        for i, (a, b) in enumerate(zip(base, top)):
            grade = abs((i-opening+32) % 64 - 32) <= 1
            f = .57 if grade else rng.uniform(.35, .72)
            x, y, z = (u + (v-u)*f for u, v in zip(a, b))
            ledge.append((x, y, z if grade else b[2]-rng.uniform(1, 4)))
        ledge[-1] = ledge[0]
        join(base, ledge, rock, opening)
        join(ledge, top, grass, opening)
    for a, b in zip(crown, crown[1:]):
        k.face([a, b, (0, 33, 40)], rng.choice(grass))

    def lane(points, width):
        edges = []
        for i, (x, y, z) in enumerate(points):
            a, b = points[max(i-1, 0)], points[min(i+1, len(points)-1)]
            t = atan2(b[1]-a[1], b[0]-a[0])
            edges.append([(x-sin(t)*w, y+cos(t)*w, z+(.11 if width == 6 else .21))
                          for w in (-width/2, width/2)])
        for (a, b), (d, c) in zip(edges, edges[1:]):
            strip(a, b, c, d, road)

    for r, cy, z in ((147, 12, 8), (88, 24, 23)):
        lane([polar(r, i*step, cy, z) for i in range(65)], 6)
    lane([(0, -194, 8), (0, -168, 8), (8, -149, 8), (22, -133, 8)]
         + [polar(147, i*step, 12, 8) for i in range(2, 6)] + [lower[5]], 11)
    lane([middle[5], (49, -69, 23), (37, -57, 23)]
         + [polar(88, i*step, 24, 23) for i in range(4, -6, -1)] + [upper[-6]], 9)
    lane([crown[-6], (-21, -13, 40), (-10, -9, 40), (0, -6, 40), (0, 10, 40)], 10)

    # Stockade curtains, pointed piles and roofed lookouts.
    for i in range(1, 63):
        a, b = polar(185, i*step, 0, 8), polar(185, (i+1)*step, 0, 8)
        x, y = (a[0]+b[0])/2, (a[1]+b[1])/2
        t = (i+.5)*step
        k.box((x, y, 11), (18.4, 1.7, 6.3), rng.choice((oak, 0x734931)), t)
        k.box((x, y, 12.5), (18.4, 2.1, .7), bark, t)
        for j in range(4):
            u, v = j/4, rng.uniform(6.1, 7.4)
            p, q = a[0]+(b[0]-a[0])*u, a[1]+(b[1]-a[1])*u
            k.box((p, q, 8+v/2), (2, 2.2, v), pine if j == 0 else oak, t)
            k.tower((p, q, 8+v), 1.48, 0, 1.7, 0xB48452, 4, t+pi/4)

    def watch(x, y, t, h):
        k.box((x, y, 9), (11, 11, 2.3), stone, t)
        k.box((x, y, 8+h/2), (8, 8, h), oak, t)
        k.box((x, y, 7+h), (11, 11, 1.8), pine, t)
        k.box((x, y, 9+h), (8, 8, 2.6), shadow, t)
        for u in (-4.5, 4.5):
            for v in (-4.5, 4.5):
                k.box((x+u*cos(t)-v*sin(t), y+v*cos(t)+u*sin(t), 9+h),
                      (1, 1, 3.5), bark, t)
        k.roof((x, y, 10.5+h), 14, 13, 6, 0x775338, t)
        k.box((x, y, 16.5+h), (1, 15, 1), gold, t)

    for i in range(8, 64, 8):
        watch(*polar(185, i*step, 0, 8)[:2], i*step, 10)
    for s in (-1, 1):
        watch(s*13, -185, 0, 15)
        k.beam((s*9, -189, 14), (s*5, -189, 19), 1.4, pine)
    k.box((0, -185, 20), (20, 8, 3.5), bark)
    k.roof((0, -185, 21.7), 11, 22, 4, honey, pi/2)
    k.box((0, -185, 25.8), (23, .8, .8), gold)

    # Farmsteads face the contour lanes. The long western byre has open stalls.
    def house(x, y, z, t, w, d, stable=False):
        h, rise = w*.39, w*.47

        def at(u, v, level):
            return x+u*cos(t)-v*sin(t), y+u*sin(t)+v*cos(t), z+level

        def block(u, v, level, a, b, c, color):
            k.box(at(u, v, level), (a, b, c), color, t)

        block(0, 0, .6, w+1, d+1, 1.4, stone)
        block(0, 0, h/2+.6, w, d, h, rng.choice((pine, 0x92502D, 0xB58050)))
        straw = rng.choice((0xB98943, 0xD3A85D, 0x977037, 0xBF914D))
        k.roof(at(0, 0, h+.6), w+3, d+3, rise, straw, t)
        block(0, 0, h+rise+.65, .95, d+4, .9, bark)
        block(0, -d/2, h*.43+.6, w*.25, .6, h*.86, shadow)
        for s in (-1, 1):
            block(s*w/2, 0, h+.4, .9, d+2, .9, bark)
            block(s*w*.34, -d/2, h*.64, 2, .5, 1.5, light)
            k.beam(at(s*(w/2+1.5), -d/2-1.55, h+.6),
                   at(-s, -d/2-1.55, h+rise+1.5), .7, oak)
            for v in (-d/2, d/2):
                block(s*w/2, v, h/2+.4, .85, .85, h+.7, bark)
        if stable:
            for j in range(6):
                v = (j-2.5)*d/6
                block(w/2, v, h*.57, .5, d/6-1, h*.72, shadow)
                block(w/2+.4, v, 2, .7, d/6, .8, oak)
            for u in (w/2, w/2+9):
                for j in range(7):
                    block(u, (j-3)*d/6, 1.7, .8, .8, 3.5, oak)
            for level in (1.2, 2.8):
                block(w/2+9, 0, level, .6, d, .55, pine)
                for v in (-d/2, d/2):
                    block(w/2+4.5, v, level, 9, .6, .55, pine)
        elif rng.random() < .55:
            block(w*.27, d*.23, h+rise*.45, 2, 2, rise, ash)

    for i in (3, 8, 11, 14, 17, 20, 23, 27, 30, 33, 36, 40, 43, 46, 49, 52, 55, 61):
        t = i*step
        house(*polar(rng.uniform(160, 163), t, 6, 8), t+pi+rng.uniform(-.16, .16),
              rng.uniform(12, 18), rng.uniform(16, 23))
    house(*polar(164, -6*step, 9, 8), pi-6*step-pi/2, 15, 37, True)
    for i in (8, 12, 16, 20, 24, 28, 32, 36, 41, 45, 49, 53, 57):
        t = i*step
        house(*polar(99, t, 21, 23), t+pi+rng.uniform(-.2, .2),
              rng.uniform(11, 16), rng.uniform(13, 17))

    # Hall of the rising sun. Swept eaves climb towards paired gilded prows.
    k.box((0, 37, 41.5), (49, 66, 3.2), stone)
    k.box((0, 37, 43), (47, 65, 1.2), ash)
    for i in range(7):
        k.box((0, -2+i, 40.25+.25*i), (21-i, 1.2, .5+.5*i), ash)
    k.box((0, 38, 49), (39, 56, 12), oak)
    k.box((0, 38, 57), (23, 56, 14), pine)
    k.box((0, 37.5, 61), (22, 70, 6.5), oak)
    for s in (-1, 1):
        for y in range(10, 67, 8):
            k.box((s*20, y, 49), (1.8, 2, 12), bark)
            k.box((s*20, y, 53), (2.1, 2.3, 1.2), gold)
            k.box((s*11.6, y, 61), (1, 2, 7), bark)
            if y < 66:
                k.box((s*19.5, y+4, 50), (.6, 4, 4), shadow)
                k.box((s*11.6, y+4, 61.5), (.6, 4, 2.5), light)
        for x in (6, 15, 20):
            k.box((s*x, 8, 49), (2, 5, 12), bark)
            k.box((s*x, 8, 53), (2.3, 5.2, 1), gold)
        k.box((s*11, 9.6, 49), (5, 1, 9), 0x215654)
        k.box((s*11, 9, 50), (2.7, .5, 2.7), gold, pi/4)
    k.box((0, 9.7, 48), (10, 1, 10), shadow)
    k.box((0, 9, 48), (.7, .6, 10), gold)

    def sweep(profile, front, rear):
        stations = [(front, 3), (front+7, .7), (front+16, 0),
                    (rear-16, 0), (rear-7, .7), (rear, 3)]
        for s in (-1, 1):
            for j, ((x, z), (u, h)) in enumerate(zip(profile, profile[1:])):
                for (y, lift), (v, end) in zip(stations, stations[1:]):
                    a, b = (s*x, y, z+lift), (s*u, y, h+lift)
                    c, d = (s*u, v, h+end), (s*x, v, z+end)
                    k.face([a, b, c, d], (honey, 0xE49A24, gold)[j])
                    k.beam(a, d, 1.2 if j == 0 else .65, gold if j == 0 else honey)
                    if y == front or v == rear:
                        k.beam(a, b, 1.5, light)
                        k.beam(d, c, 1.5, light)
            for y, lift in (stations[0], stations[-1]):
                for (x, z), (u, h) in zip(profile, profile[1:]):
                    k.face([(s*x, y, z+lift), (s*u, y, h+lift),
                            (s*u, y, profile[0][1]-1), (s*x, y, profile[0][1]-1)], oak)
    sweep([(25, 53), (19, 54), (15, 56), (0, 63)], 4, 71)
    sweep([(16, 62), (10, 64), (5, 68), (0, 74)], 2, 73)
    for y, direction in ((2, -1), (73, 1)):
        k.beam((0, y, 77), (0, y-direction*8, 74.4), 1.7, light)
        for s in (-1, 1):
            k.beam((s*6, y, 70), (-s*3, y+direction*3, 80), 1.35, gold)
            k.beam((-s*3, y+direction*3, 80), (-s*5, y+direction*5, 81), 1.5, light)
    k.beam((0, 10, 74.4), (0, 65, 74.4), 1.6, light)
    for i in range(12):
        t = i*pi/6
        k.beam((1.7*cos(t), 1, 67+1.7*sin(t)), (4*cos(t), 1, 67+4*sin(t)), .65, gold)
    k.face([(2.1*cos(i*pi/6), .9, 67+2.1*sin(i*pi/6)) for i in range(12)], light)
