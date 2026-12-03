"""מחולל src/styles/skins.css (הסקינים הוקטוריים לכל ערכה). הרצה: python tools/gen_skins.py
אש ומים מציאותיים נוצרים בזמן ריצה ב-src/ui/realfx.ts, והאנימציות שלהם ב-src/styles/skins-real.css."""
import random, math, io

import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "styles", "skins.css")


def uri(svg: str) -> str:
    s = svg.replace('"', "'").replace('<', '%3C').replace('>', '%3E').replace('#', '%23')
    return 'url("data:image/svg+xml,' + s + '")'


def f(n):
    return ('%.1f' % n).rstrip('0').rstrip('.')


# ---------------------------------------------------------------- flames
def tongue(cx, w, h, H, lean):
    # a flame tongue: wide base, S-curved body, pointed curling tip
    x0, x1 = cx - w, cx + w
    tipx, tipy = cx + lean, H - h
    return (
        f"M{f(x0)},{f(H)} "
        f"C{f(x0 - w * .1)},{f(H - h * .30)} {f(cx - w * .75 + lean * .2)},{f(H - h * .50)} {f(cx - w * .25 + lean * .6)},{f(H - h * .72)} "
        f"C{f(cx - w * .05 + lean * .8)},{f(H - h * .88)} {f(tipx - lean * .1)},{f(tipy + h * .08)} {f(tipx)},{f(tipy)} "
        f"C{f(tipx + w * .10)},{f(tipy + h * .20)} {f(cx + w * .70 + lean * .5)},{f(H - h * .58)} {f(cx + w * .72)},{f(H - h * .36)} "
        f"C{f(x1 + w * .08)},{f(H - h * .22)} {f(x1)},{f(H - h * .10)} {f(x1)},{f(H)} Z"
    )


def flames(W, H, tongues, grad, seed, core=None):
    rnd = random.Random(seed)
    paths = []
    for (cx, w, h, lean) in tongues:
        paths.append(f"<path d='{tongue(cx, w, h, H, lean)}' fill='url(%23g)'/>")
        # the same tongue wrapped across the tile edge so the loop is seamless
        if cx - w < 0:
            paths.append(f"<path d='{tongue(cx + W, w, h, H, lean)}' fill='url(%23g)'/>")
        if cx + w > W:
            paths.append(f"<path d='{tongue(cx - W, w, h, H, lean)}' fill='url(%23g)'/>")
    inner = ''
    if core:
        for (cx, w, h, lean) in tongues:
            for off in (0, W, -W):
                if -w < cx + off < W + w:
                    inner += f"<path d='{tongue(cx + off, w * .52, h * .56, H, lean * .5)}' fill='url(%23c)'/>"
    stops = ''.join(f"<stop offset='{o}' stop-color='{c}' stop-opacity='{a}'/>" for o, c, a in grad)
    cstops = ''.join(f"<stop offset='{o}' stop-color='{c}' stop-opacity='{a}'/>" for o, c, a in core) if core else ''
    svg = (f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'>"
           f"<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'>{stops}</linearGradient>"
           + (f"<linearGradient id='c' x1='0' y1='0' x2='0' y2='1'>{cstops}</linearGradient>" if core else '')
           + f"</defs><rect x='0' y='{H - 7}' width='{W}' height='7' fill='url(%23g)'/>"
           + ''.join(paths) + inner + "</svg>")
    return uri(svg)


def embers(W, H, seed):
    rnd = random.Random(seed)
    c = ''
    for _ in range(7):
        x, y, r = rnd.uniform(4, W - 4), rnd.uniform(6, H - 6), rnd.uniform(.7, 1.7)
        c += f"<circle cx='{f(x)}' cy='{f(y)}' r='{f(r * 2.6)}' fill='%23ff9a3a' opacity='.22'/><circle cx='{f(x)}' cy='{f(y)}' r='{f(r)}' fill='%23ffd98a' opacity='.95'/>"
    return uri(f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}'>{c}</svg>")


# ---------------------------------------------------------------- waves
def wave(W, H, amp, top, fill_top, fill_bot, foam, phase=0):
    y = top
    a = amp
    d = (f"M0,{f(y)} C{f(W * .125)},{f(y - a)} {f(W * .375)},{f(y - a)} {f(W * .5)},{f(y)} "
         f"S{f(W * .875)},{f(y + a)} {f(W)},{f(y)}")
    closed = d + f" L{W},{H} L0,{H} Z"
    svg = (f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}' viewBox='0 0 {W} {H}'>"
           f"<defs><linearGradient id='w' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='{fill_top[0]}' stop-opacity='{fill_top[1]}'/>"
           f"<stop offset='1' stop-color='{fill_bot[0]}' stop-opacity='{fill_bot[1]}'/></linearGradient></defs>"
           f"<path d='{closed}' fill='url(%23w)'/>"
           f"<path d='{d}' fill='none' stroke='{foam[0]}' stroke-opacity='{foam[1]}' stroke-width='{foam[2]}' stroke-linecap='round'/></svg>")
    return uri(svg)


# ---------------------------------------------------------------- bubbles
def bubbles(W, H, n, rmin, rmax, seed, stroke, fill):
    rnd = random.Random(seed)
    c = ''
    pts = []
    for _ in range(n):
        for _try in range(30):
            r = rnd.uniform(rmin, rmax)
            x, y = rnd.uniform(r + 1, W - r - 1), rnd.uniform(r + 1, H - r - 1)
            if all((x - px) ** 2 + (y - py) ** 2 > (r + pr + 3) ** 2 for px, py, pr in pts):
                pts.append((x, y, r))
                break
    for x, y, r in pts:
        c += (f"<circle cx='{f(x)}' cy='{f(y)}' r='{f(r)}' fill='{fill}' stroke='{stroke}' stroke-width='1'/>"
              f"<path d='M{f(x - r * .55)},{f(y - r * .1)} A{f(r * .6)},{f(r * .6)} 0 0 1 {f(x - r * .05)},{f(y - r * .58)}' fill='none' stroke='%23fff' stroke-opacity='.8' stroke-width='1.1' stroke-linecap='round'/>")
    return uri(f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}'>{c}</svg>")


# ---------------------------------------------------------------- stars
def star4(x, y, s, fill, op):
    return (f"<path d='M{f(x)},{f(y - s)} L{f(x + s * .22)},{f(y - s * .22)} L{f(x + s)},{f(y)} L{f(x + s * .22)},{f(y + s * .22)} "
            f"L{f(x)},{f(y + s)} L{f(x - s * .22)},{f(y + s * .22)} L{f(x - s)},{f(y)} L{f(x - s * .22)},{f(y - s * .22)} Z' fill='{fill}' opacity='{op}'/>")


def stars(W, H, dots, sparkles, seed, colors, glow):
    rnd = random.Random(seed)
    c = ''
    for _ in range(dots):
        x, y, r = rnd.uniform(2, W - 2), rnd.uniform(2, H - 2), rnd.uniform(.5, 1.4)
        c += f"<circle cx='{f(x)}' cy='{f(y)}' r='{f(r)}' fill='{rnd.choice(colors)}' opacity='{f(rnd.uniform(.45, .95))}'/>"
    for _ in range(sparkles):
        x, y, s = rnd.uniform(8, W - 8), rnd.uniform(8, H - 8), rnd.uniform(3, 6)
        c += f"<circle cx='{f(x)}' cy='{f(y)}' r='{f(s * 1.9)}' fill='{glow}' opacity='.16'/>" + star4(x, y, s, rnd.choice(colors), .95)
    return uri(f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}'>{c}</svg>")


# ---------------------------------------------------------------- petals
def petals(W, H, n, smin, smax, seed, c1, c2, opmin, opmax):
    rnd = random.Random(seed)
    c = ''
    defs = f"<defs><linearGradient id='p' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='{c1}'/><stop offset='1' stop-color='{c2}'/></linearGradient></defs>"
    for _ in range(n):
        x, y = rnd.uniform(10, W - 10), rnd.uniform(10, H - 10)
        s, rot = rnd.uniform(smin, smax), rnd.uniform(0, 360)
        op = rnd.uniform(opmin, opmax)
        c += (f"<g transform='translate({f(x)} {f(y)}) rotate({f(rot)}) scale({f(s)})' opacity='{f(op)}'>"
              f"<path d='M0,-9 C7,-8 10,1 0,10 C-10,1 -7,-8 0,-9 Z' fill='url(%23p)'/>"
              f"<path d='M0,-7 C1,-2 1,3 0,8' stroke='%23fff' stroke-opacity='.35' stroke-width='.7' fill='none'/></g>")
    return uri(f"<svg xmlns='http://www.w3.org/2000/svg' width='{W}' height='{H}'>{defs}{c}</svg>")


# ================================================================ skins
skins = {}

# ---- DUSK: realistic silent flames
fg_front = [(0, '#c81e0a', 0), (.30, '#e8420f', .55), (.58, '#ff8a1c', .9), (.84, '#ffc83d', 1), (1, '#fff3b0', 1)]
fg_back = [(0, '#8a0f05', 0), (.35, '#c0260a', .5), (.7, '#ff5a14', .85), (1, '#ff9a2a', 1)]
fg_core = [(0, '#ffd23a', 0), (.5, '#ffe27a', .85), (1, '#fffbe6', 1)]
dusk_front = flames(84, 54, [(10, 9, 30, -3), (31, 11, 42, 3), (54, 9, 34, -4), (73, 10, 38, 4)], fg_front, 1, core=fg_core)
dusk_back = flames(132, 62, [(16, 15, 44, 4), (52, 17, 58, -4), (88, 14, 46, 5), (118, 15, 52, -3)], fg_back, 2)
dusk_emb = embers(64, 100, 7)
skins['dusk'] = dict(
    l1=dusk_emb, l2=dusk_front, l3=dusk_back,
    s1='64px 100px', s2='84px 54px', s3='132px 62px',
    r='repeat,repeat-x,repeat-x', p='0 0,0 100%,0 100%', h='46px', mh='58%', rh='30px', o='.85',
    anim='dk 5.5s steps(110) infinite,dkf 1.9s ease-in-out infinite alternate',
    glow='0 0 24px rgba(255,110,30,.30),0 -2px 30px rgba(255,80,20,.16)',
    kf="""@keyframes dk{
  0%{background-position:0 0,0 100%,0 100%}
  25%{background-position:-6px -26px,-21px 96%,33px 100%}
  50%{background-position:4px -50px,-42px 100%,66px 95%}
  75%{background-position:-3px -76px,-63px 95%,99px 100%}
  100%{background-position:0 -100px,-84px 100%,132px 100%}}
@keyframes dkf{
  0%{transform:scaleY(1) skewX(0)}
  22%{transform:scaleY(1.08) skewX(1.6deg)}
  48%{transform:scaleY(.94) skewX(-1.2deg)}
  71%{transform:scaleY(1.12) skewX(-1.8deg)}
  100%{transform:scaleY(1.02) skewX(1deg)}}""")

# ---- OCEAN: layered waves
ow1 = wave(200, 46, 9, 22, ('#3fb6ff', .42), ('#0a5fb5', .55), ('#e6faff', .55, 1.3))
ow2 = wave(140, 40, 7, 20, ('#5ee0e8', .38), ('#0b78c2', .5), ('#ffffff', .6, 1.2))
ow3 = wave(96, 34, 5, 17, ('#9bf0ff', .34), ('#1590d8', .45), ('#ffffff', .7, 1.2))
skins['ocean'] = dict(
    l1=ow3, l2=ow2, l3=ow1,
    s1='96px 34px', s2='140px 40px', s3='200px 46px',
    r='repeat-x,repeat-x,repeat-x', p='0 100%,0 100%,0 100%', h='46px', mh='62%', rh='30px', o='.9',
    anim='ow 4.8s steps(96) infinite,owb 2.6s ease-in-out infinite alternate',
    glow='0 0 24px rgba(40,160,255,.26),0 -2px 28px rgba(80,220,255,.14)',
    kf="""@keyframes owb{0%{transform:translateY(1px) scaleY(.96)}100%{transform:translateY(-2px) scaleY(1.07)}}
@keyframes ow{
  0%{background-position:0 100%,0 100%,0 100%}
  25%{background-position:-24px 94%,35px 100%,-50px 95%}
  50%{background-position:-48px 100%,70px 94%,-100px 100%}
  75%{background-position:-72px 95%,105px 100%,-150px 94%}
  100%{background-position:-96px 100%,140px 100%,-200px 100%}}""")

# ---- MINT: fizzing bubbles
skins['mint'] = dict(
    l1=bubbles(110, 150, 4, 3, 8, 11, '%23b8ffe6', '%2378ffcc22'),
    l2=bubbles(170, 230, 3, 7, 14, 12, '%23d6fff0', '%2378ffcc14'),
    l3='linear-gradient(to top,rgb(var(--ar) / .30),transparent 62%)',
    s1='110px 150px', s2='170px 230px', s3='100% 100%',
    r='repeat,repeat,no-repeat', p='0 0,0 0,0 0', h='100%', o='.62',
    anim='mn 7s steps(112) infinite',
    glow='0 0 22px rgb(var(--ar) / .20)',
    mask='linear-gradient(to bottom,transparent 0,#000 24%,#000 100%)',
    kf="""@keyframes mn{
  0%{background-position:0 0,0 0,0 0}
  100%{background-position:12px -150px,-9px -230px,0 0}}""")

# ---- VIOLET: starfield
vst = '%23e9ddff'
skins['violet'] = dict(
    l1=stars(130, 104, 12, 3, 21, [vst, '%23ffffff', '%23c9b3ff'], '%23b69cff'),
    l2=stars(190, 150, 9, 2, 22, ['%23ffd9f2', '%23b6d4ff', '%23ffffff'], '%238ab4ff'),
    l3='radial-gradient(70% 130% at 18% 100%,rgba(150,110,255,.34),transparent 70%),radial-gradient(55% 110% at 88% 100%,rgba(70,120,255,.26),transparent 70%)',
    s1='130px 104px', s2='190px 150px', s3='100% 100%',
    r='repeat,repeat,no-repeat', p='0 0,0 0,0 0', h='100%', o='.9',
    anim='vt 40s steps(200) infinite,vtf 3.4s ease-in-out infinite alternate',
    glow='0 0 22px rgba(160,120,255,.22)',
    kf="""@keyframes vt{
  0%{background-position:0 0,0 0,0 0}
  100%{background-position:-130px 52px,190px -75px,0 0}}
@keyframes vtf{0%{opacity:.55}50%{opacity:.95}100%{opacity:.7}}""")

# ---- ROSE: drifting petals
skins['rose'] = dict(
    l1=petals(150, 190, 4, .55, .8, 31, '%23ffd0e4', '%23ff7fb2', .55, .9),
    l2=petals(210, 260, 3, 1.0, 1.4, 32, '%23ffb3d3', '%23ff5c9c', .14, .26),
    l3='linear-gradient(to top,rgba(255,110,170,.30),transparent 64%)',
    s1='150px 190px', s2='210px 260px', s3='100% 100%',
    r='repeat,repeat,no-repeat', p='0 0,0 0,0 0', h='100%', o='.75',
    anim='rs 15s steps(150) infinite,rsf 4s ease-in-out infinite alternate',
    glow='0 0 22px rgba(255,110,170,.20)',
    kf="""@keyframes rsf{0%{transform:translateX(-2px)}100%{transform:translateX(3px)}}
@keyframes rs{
  0%{background-position:0 0,0 0,0 0}
  50%{background-position:-34px -95px,26px -130px,0 0}
  100%{background-position:0 -190px,0 -260px,0 0}}""")

# ---- GOLD: glitter
gd = ['%23fff1b8', '%23f2c75c', '%23ffffff']
skins['gold'] = dict(
    l1=stars(110, 100, 9, 3, 41, gd, '%23f2c75c'),
    l2=stars(76, 90, 7, 1, 42, gd, '%23f2c75c'),
    l3='linear-gradient(to top,rgba(242,199,92,.34),transparent 66%)',
    s1='110px 100px', s2='76px 90px', s3='100% 100%',
    r='repeat,repeat,no-repeat', p='0 0,0 0,0 0', h='100%', o='.9',
    anim='gl 16s steps(160) infinite,glf 2.2s ease-in-out infinite alternate',
    glow='0 0 22px rgba(242,199,92,.24)',
    kf="""@keyframes gl{
  0%{background-position:0 0,0 0,0 0}
  100%{background-position:110px -100px,-76px -90px,0 0}}
@keyframes glf{0%{opacity:.6}50%{opacity:1}100%{opacity:.72}}""")

# ---- GRAPHITE: technical grid and scan line
skins['graphite'] = dict(
    l1='linear-gradient(to bottom,transparent,rgba(255,255,255,.30) 50%,transparent)',
    l2='linear-gradient(rgba(255,255,255,.085) 1px,transparent 1px)',
    l3='linear-gradient(90deg,rgba(255,255,255,.085) 1px,transparent 1px)',
    s1='100% 46px', s2='100% 20px', s3='20px 100%',
    r='no-repeat,repeat,repeat', p='0 130%,0 0,0 0', h='100%', o='.9',
    anim='gr 5.5s steps(110) infinite',
    glow='0 0 18px rgba(200,205,225,.14)',
    kf="""@keyframes gr{
  0%{background-position:0 130%,0 0,0 0}
  100%{background-position:0 -40%,0 0,0 0}}""")

HOT = '.btn.primary,.gl-add,.fin,.addb,.hero,.mc,.sumrow,.nudge,.streak,.pl.dn'
STATIC = '.g:not(.sheet):not(.toast):not(.fs):not(.bsh),.btn,.chip,.fin,.addb,.pl,.wb'

ROWS = '.ent,.row2,.lrow,.it,.ev,.stp,.slot-h'
STATIC = STATIC + ',' + ROWS
css = io.StringIO()
w = css.write
w("/* נוצר אוטומטית (gen_skins.py). סקינים לכל ערכה: כפתורים וכרטיסים. פועל רק כש-body.skin */\n")
w(":where(body.skin) :where(.btn,.chip,.fin,.wb,.pl){position:relative}\n")
w(":where(body.skin) :where(.btn,.chip,.fin,.wb,.pl,.g){isolation:isolate}\n")
w(f"body.skin :is({STATIC})::after{{content:\"\";position:absolute;top:auto;left:0;right:0;bottom:0;height:var(--sk-h);max-height:var(--sk-mh,100%);border-radius:inherit;pointer-events:none;z-index:-1;"
  "background-color:transparent;background-image:var(--sk-l1),var(--sk-l2),var(--sk-l3);background-size:var(--sk-s1),var(--sk-s2),var(--sk-s3);"
  "background-repeat:var(--sk-r);background-position:var(--sk-p);opacity:calc(var(--sk-o) * .62);-webkit-mask-image:var(--sk-mask,none);mask-image:var(--sk-mask,none);"
  "transform-origin:50% 100%;animation:var(--sk-anim-l,none);animation-delay:var(--dl,0s),calc(var(--dl,0s) * .63);animation-play-state:var(--sk-ps,running)}\n")
w(f"body.skin:not(#r) :is({HOT})::after{{opacity:var(--sk-o);animation:var(--sk-anim);animation-delay:var(--dl,0s),calc(var(--dl,0s) * .63);animation-play-state:var(--sk-ps,running)}}\n")
for n, d in ((2, "-1.3s"), (3, "-2.9s"), (5, "-4.1s"), (7, "-0.7s")):
    w(f"body.skin :is({STATIC}):nth-child({n}n)::after{{--dl:{d}}}\n")
w(f"body.skin:not(#r) :is({ROWS})::after{{height:var(--sk-rh,var(--sk-h));opacity:calc(var(--sk-o) * .4)}}\n")
w(f":where(body.skin) :where({ROWS}){{position:relative;isolation:isolate}}\n")
w("body.skin:not(#r) :is(.chip,.wb,.pl,.g.ib,.btn.sm)::after{max-height:42%}\n")
w("body.skin .tab{text-shadow:0 0 5px rgba(0,0,0,.7)}\n")
w("body.skin:not(#r) :is(.btn.primary,.fin,.gl-add):active::after{filter:brightness(1.35) saturate(1.2)}\n")
w(f"body.skin:not(#r) :is({HOT}){{box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(255,255,255,.04),0 10px 34px rgba(0,0,0,.4),var(--sk-glow)}}\n")
w("body.skin:not(#r) :is(.btn.primary,.fin,.gl-add,.addb)::after{opacity:calc(var(--sk-o) * .75)}\n")
w("body.skin:not(#r) :is(.btn.primary,.fin,.addb,.pl.dn){box-shadow:var(--sk-glow)}\n")
w("body.skin :is(.mc,.chip,.btn:not(.primary),.sumrow,.nudge){text-shadow:0 0 5px rgba(0,0,0,.65)}\n")
w("@media (prefers-reduced-motion:reduce){body.skin ::after{animation:none!important}}\n\n")

for name, s in skins.items():
    w(f"body.skin[data-skin=\"{name}\"]{{\n")
    for k in ('l1', 'l2', 'l3'):
        w(f"  --sk-{k}:{s[k]};\n")
    w(f"  --sk-s1:{s['s1']};--sk-s2:{s['s2']};--sk-s3:{s['s3']};\n")
    w(f"  --sk-r:{s['r']};--sk-p:{s['p']};--sk-h:{s['h']};--sk-o:{s['o']};\n")
    w(f"  --sk-anim:{s['anim']};--sk-anim-l:{s['anim'].split(',')[0].strip()};--sk-glow:{s['glow']};\n")
    if 'rh' in s:
        w(f"  --sk-rh:{s['rh']};\n")
    if 'mh' in s:
        w(f"  --sk-mh:{s['mh']};\n")
    if 'mask' in s:
        w(f"  --sk-mask:{s['mask']};\n")
    w("}\n")
    w(s['kf'] + "\n\n")

open(OUT, 'w', encoding='utf-8', newline='\n').write(css.getvalue())
print(len(css.getvalue()) // 1024, 'KB')
