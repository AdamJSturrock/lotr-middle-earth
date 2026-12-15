"""The Hornburg, a stepped limestone stronghold above the valley sluice."""

from math import atan2, cos, hypot, pi, sin, tau
from random import Random


def build(k):
    rng = Random(31427)
    ashlar = (0xABA494, 0xB7B09F, 0xA39E92, 0xB1AA99)
    rock = (0x504F53, 0x666367, 0x756F68, 0x595B60, 0x81796D)
    base, band, cap = 0x65656A, 0x89867D, 0xDED1AE
    court, road, shadow = 0x928775, 0xC1AC89, 0x202731
    tile, ridge, gold = 0x284554, 0x416373, 0xE9AD4C
    cloth, fold = 0x116458, 0x258778
    box, tower, face = k.box, k.tower, k.face

    def flag(x, y, z, h=8):
        k.beam((x, y, z), (x, y, z+h), .28, 0x563D2D)
        tower((x, y, z+h), .45, 0, 1, gold, 6)
        a = (x, y, z+h-.4)
        b = (x, y, z+h*.54)
        c = (x+h*.46, y+.9, z+h-.85)
        d = (c[0], c[1], b[2]-.45)
        e, f = (x, y, a[2]-.42), (c[0], c[1], c[2]-.42)
        face([e, b, d, f], cloth)
        face([c, d, (x+h, y+.25, z+h*.68)], fold)
        face([a, c, f, e], gold)

    def crag(x, y, r, low, high, n):
        # Fractured talus, with a continuous shoulder under the dressed stone.
        rings = []
        for z, scale, jitter in ((low, 1.24, .12), (high-6, 1.08, .07),
                                 (high, 1, 0)):
            row = []
            for i in range(n):
                a = tau*i/n
                rr = r*(scale+rng.uniform(-jitter, jitter))
                dz = rng.uniform(-4, 2) if len(rings) == 1 else 0
                row.append((x+rr*cos(a), y+rr*sin(a), z+dz))
            rings.append(row)
        for lower, upper in zip(rings, rings[1:]):
            for i in range(n):
                face([lower[i-1], lower[i], upper[i]], rng.choice(rock))
                face([lower[i-1], upper[i], upper[i-1]], rng.choice(rock))
        tower((x, y, high-1), r+1, r, 1.4, court, n)

    def curtain(x, y, r, z, h, n):
        # Omit the southern bay for the entrance between the two gate drums.
        for i in range(1, n):
            a = tau*i/n-pi/2
            def at(offset, height):
                return (x+offset*cos(a), y+offset*sin(a), height)
            span = 2*r*sin(pi/n)
            yaw = a+pi/2
            box(at(r, z+h/2), (span+1.1, 5, h), rng.choice(ashlar), yaw)
            box(at(r, z+h-.8), (span+1.2, 5.7, .9), cap, yaw)
            for j in (-1, 0, 1):
                b = a+j*tau/(3*n)
                box((x+(r+1.5)*cos(b), y+(r+1.5)*sin(b), z+h+1.1),
                    (span*.2, 1.9, 2.3), rng.choice(ashlar), b+pi/2)

    def drum(x, y, z, r, h, spire=0, banner=False):
        n = 16 if r >= 10 else 12
        top = z+h
        if 0 < z < 45:
            foot = 0 if z < 18 else 17
            tower((x, y, foot), r*1.5, r*1.23, z-foot, base, n)
        tower((x, y, z), r*1.23, r, h*.27, base, n)
        tower((x, y, z+h*.26), r, r, h*.74, rng.choice(ashlar), n)
        tower((x, y, z+h*.26), r+.45, r+.45, .8, band, n)
        tower((x, y, top-3.6), r, r+1.15, 1.9, band, n)
        tower((x, y, top-1.7), r+1.15, r+1.15, 1.7, cap, n)
        for i in range(n):
            a = (i+.5)*tau/n
            def radial(d, level):
                return (x+d*cos(a), y+d*sin(a), level)
            if not spire or i % 2 == 0:
                box(radial(r, top+1), (2, 3.5*r/n, 2.1), rng.choice(ashlar), a)
            for level in ([top-7, top-15] if h > 25 else [top-7]):
                if level == top-15 and i % 2:
                    continue
                d = r*cos(pi/n)
                box(radial(d, level), (.24, r*.15, 3.4), shadow, a)
                if level == top-7 and (spire or r > 8):
                    box(radial(d, level-1.8), (.62, r*.21, .4), cap, a)
        if spire:
            tower((x, y, top), r*.86, r*.86, 3, band, n)
            tower((x, y, top+3), r+1, r*.58, spire*.31, tile, n)
            tower((x, y, top+3+spire*.31), r*.63, .42, spire*.69, ridge, n)
            top += spire+3
        if banner:
            flag(x, y, top, 9)

    def vault(x, y, z, r, spring, height, depth):
        """Barrel vault with alternating voussoirs and a projecting keystone."""
        front, back = y-depth/2, y+depth/2
        for sign in (-1, 1):
            box((x+sign*(r+1), y, z+height/2), (2, depth, height), band)
            box((x+sign*(r+.8), front-.35, z+spring/2), (1.6, 1, spring), cap)
        for i in range(11):
            a, b = pi*i/11, pi*(i+1)/11
            def arc(t, radius, plane):
                return (x+radius*cos(t), plane, z+spring+radius*sin(t))
            p, q = arc(a, r, front), arc(b, r, front)
            u, v = arc(a, r, back), arc(b, r, back)
            face([p, q, v, u], base)
            for left, right in ((p, q), (v, u)):
                face([left, right, (*right[:2], z+height), (*left[:2], z+height)], band)
            outer = r+(2.1 if i == 5 else 1.5)
            lip = front-(1 if i == 5 else .7)
            A, B = arc(a, r, lip), arc(b, r, lip)
            C, D = arc(a, outer, lip), arc(b, outer, lip)
            face([A, B, D, C], cap if i % 2 else 0xC3B598)
            face([A, p, q, B], base)
            face([C, D, arc(b, outer, front), arc(a, outer, front)], ashlar[0])
        box((x, y, z+height+.25), (2*r+4, depth+1, .6), cap)

    # Three offset baileys step up towards the north-west cliff.
    crag(-104, 29, 77, 0, 17.6, 40)
    crag(-109, 45, 48, 18, 33.6, 32)
    crag(-119, 55, 28, 34, 46.6, 24)
    curtain(-104, 29, 75, 17, 10, 32)
    curtain(-109, 45, 47, 33, 11, 22)
    for x, y, h in [(-175, 5, 19), (-158, 81, 16), (-51, 82, 17),
                    (-35, 0, 20), (-61, -32, 15), (-150, -30, 16)]:
        drum(x, y, 16, 8, h, banner=h >= 19)
    for x, y in [(-154, 34), (-71, 17), (-90, 88), (-140, 80)]:
        drum(x, y, 32, 8, 19, 9 if y > 40 else 0)
    drum(-119, 55, 46, 17, 22, 9, True)
    drum(-132, 47, 45, 7, 28, 10)
    drum(-104, 49, 45, 6, 22, 9)

    # Slate-roofed halls and galleries on the two lower terraces.
    for x, y, z, w, length, h in [(-164, 39, 18, 11, 32, 10),
                                   (-46, 36, 18, 12, 38, 9),
                                   (-84, 49, 34, 13, 32, 14),
                                   (-134, 21, 34, 13, 17, 11)]:
        box((x, y, z+h/2), (w, length, h), ashlar[1])
        k.roof((x, y, z+h), w+2, length+2, 6, tile)
        box((x, y, z+h+6), (.65, length+2.5, .6), gold)
        for sign in (-1, 1):
            for i in range(1, int(length/4)):
                box((x+sign*w/2, y-length/2+i*4, z+h-3), (.3, 1.5, 4), shadow)

    for x, y, z, r in [(-104, -49, 18, 6), (-109, -3, 34, 4)]:
        vault(x, y, z, r, 5, 14, 11)
        box((x, y, z+6), (2*r, .8, 12), 0x473125)
        for j in range(-r+1, r, 2):
            box((x+j, y-.46, z+5), (.28, .25, 10), shadow)
        for level in (2, 6):
            box((x, y-.6, z+level), (2*r, .25, .46), gold)
        for sign in (-1, 1):
            tx = x+sign*(r+8)
            drum(tx, y, z-3, 8.5, 25, banner=True)
            # Hanging green standards with a gold lozenge and pointed hem.
            fy = y-8.65
            box((tx, fy, z+12), (4.5, .46, .45), gold)
            face([(tx+u, fy, z+v) for u, v in
                  [(-1.9, 12), (-1.9, 5), (0, 3), (1.9, 5), (1.9, 12)]], cloth)
            face([(tx+u, fy-.04, z+v) for u, v in
                  [(0, 10.5), (-1.2, 8), (0, 5.5), (1.2, 8)]], gold)
        for j in range(-r, r+1, 3):
            box((x+j, y-5, z+15.5), (1.9, 1.6, 2), ashlar[1])

    # Mitred ramp sections share their cross-sections, including at bends.
    def ramp(points, width):
        rows = []
        for i, (x, y, z) in enumerate(points):
            a, b = points[max(0, i-1)], points[min(len(points)-1, i+1)]
            angle = atan2(b[1]-a[1], b[0]-a[0])
            rows.append([(x-s*sin(angle)*width/2, y+s*cos(angle)*width/2, z)
                         for s in (-1, 1)])
        for (a, b), (c, d) in zip(rows, rows[1:]):
            face([a, c, d], road)
            face([a, d, b], road)
            for p, q in ((a, c), (b, d)):
                face([(*p[:2], 0), (*q[:2], 0), q, p], base)
                for dz, size, color in ((0, 1.6, band), (1, .85, cap)):
                    k.beam((*p[:2], p[2]+dz), (*q[:2], q[2]+dz), size, color)
                tower((*p[:2], 0), 2.1, 1.25, p[2]+1.5, ashlar[2], 8)
                tower((*p[:2], p[2]+1.5), 1.5, 1.5, .45, cap, 8)

    ramp([(-104, -49, 18.1), (-104, -72, 17), (-97, -86, 15.5),
          (-79, -96, 14), (-46, -100, 11), (-16, -108, 8),
          (5, -123, 5), (22, -146, 2), (42, -161, .1)], 13)
    ramp([(-109, -4, 34.1), (-109, -17, 31), (-97, -28, 27),
          (-78, -28, 23), (-65, -18, 18.1)], 9)

    # The valley curtain changes bearing at the watch drums.
    def wall(a, b):
        dx, dy = b[0]-a[0], b[1]-a[1]
        length, yaw = hypot(dx, dy), atan2(dy, dx)
        def point(t, off, z):
            return (a[0]+dx*t-off*sin(yaw), a[1]+dy*t+off*cos(yaw), z)
        for z, depth, h, color in [(3, 12, 6, base), (11, 10, 12, ashlar[2]),
                                   (16.6, 11, 1, cap), (18, 2, 2, ashlar[0])]:
            box(point(.5, -4 if z == 18 else 0, z), (length, depth, h), color, yaw)
        count = round(length/4)
        for i in range(count):
            box(point((i+.5)/count, -4, 20), (2.4, 2, 2.2), rng.choice(ashlar), yaw)
        bays = round(length/15)
        for i in range(bays):
            t = (i+.5)/bays
            k.beam(point(t, -9, 1.8), point(t, -5, 15), 3.7, band)
            box(point(t, -8.5, 1.5), (5, 5, 3), base, yaw)
            box(point(t, -5, 13), (4.4, 4.8, .75), cap, yaw)
            box(point(t+.32/bays, -5, 12), (1.2, .32, 3.5), shadow, yaw)
    wall((-40, 2), (42, -14))
    wall((42, -14), (102, -14))
    wall((118, -14), (177, -14))
    wall((177, -14), (229, 9))
    vault(110, -14, 0, 6, 4, 16.6, 10)
    box((110, -18, 18), (16, 2, 2), ashlar[0])
    for j in range(4):
        box((104+4*j, -18, 20), (2.4, 2, 2.2), cap)
    for j in range(-5, 6, 2):
        h = 4+(36-j*j)**.5
        box((110+j, -16, h/2), (.38, .5, h), shadow)
    for z in (2, 5):
        box((110, -16, z), (12, .6, .38), shadow)
    # Shallow outfall widens into a stony fan below the grate.
    face([(105, -8, .14), (104, -24, .14), (116, -24, .14), (115, -8, .14)], 0x37636A)
    face([(104, -24, .14), (101, -35, .14), (117, -35, .14), (116, -24, .14)], 0x48757A)
    face([(101, -35, .14), (106, -40, .14), (113, -39, .14), (117, -35, .14)], 0x48757A)
    for side in (-1, 1):
        for i in range(6):
            r = rng.uniform(1, 2.6)
            tower((110+side*(6+.38*i), -21-2.6*i, 0), r, .54*r,
                  rng.uniform(.6, 1.7), rng.choice(rock), 6, rng.random())
    for x, y, h in [(42, -14, 25), (177, -14, 24), (229, 9, 29)]:
        drum(x, y, 0, 8, h, banner=True)
