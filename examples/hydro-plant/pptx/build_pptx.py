import io
import json
import re
import subprocess
import sys
from pathlib import Path

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

UI, CLIPS, OUT = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
DATA = json.loads(Path(UI).read_text())
SLIDES, UNITS, ZONES = DATA["slides"], DATA["units"], DATA["zones"]
VIEWS = {"metszet": "Metszet", "kulso": "Külső nézet", "rontgen": "Röntgen"}
INSIDE = {"csigahaz", "turbina", "szivocso", "generator", "vezerlo", "gereb"}
LOADS = [40, 100, 115]
PX = 9525
PAGE = (12, 13, 13)
SANS, MONO = "Arial", "Consolas"
P14 = "http://schemas.microsoft.com/office/powerpoint/2010/main"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
P = "http://schemas.openxmlformats.org/presentationml/2006/main"


def emu(v):
    return Emu(round(v * PX))


def rgba(text):
    v = [float(x) for x in re.findall(r"[\d.]+", text)]
    return tuple(int(x) for x in v[:3]), (v[3] if len(v) > 3 else 1.0)


def blend(text, under=(17, 18, 18)):
    c, a = rgba(text)
    return tuple(round(x * a + u * (1 - a)) for x, u in zip(c, under))


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True)
    return round(float(out.stdout) * 1000)


prs = Presentation()
prs.slide_width, prs.slide_height = emu(1280), emu(720)
prs.core_properties.title = "Duzzasztógátas vízerőmű – interaktív bemutató"
prs.core_properties.author = ""
prs.core_properties.language = "hu-HU"


def prepare_master():
    master = prs.slide_master
    keep = next(l for l in prs.slide_layouts if l.name == "Title Only")
    for layout in list(prs.slide_layouts):
        if layout is not keep:
            prs.slide_layouts.remove(layout)
    keep.element.cSld.set("name", "Modellnézet")
    for holder in (master, keep):
        for sp in list(holder.placeholders):
            if sp.placeholder_format.type is not None and sp.placeholder_format.idx in (10, 11, 12):
                sp._element.getparent().remove(sp._element)
    for sp in master.placeholders:
        if sp.placeholder_format.idx == 1:
            sp.left, sp.top, sp.width, sp.height = emu(34), emu(110), emu(1212), emu(380)
        else:
            sp.left, sp.top, sp.width, sp.height = emu(34), emu(536), emu(398), emu(32)
    for sp in keep.placeholders:
        sp.left, sp.top, sp.width, sp.height = emu(34), emu(536), emu(398), emu(32)
    title = master.element.find(f".//{qn('p:titleStyle')}/{qn('a:lvl1pPr')}")
    title.set("algn", "l")
    run = title.find(qn("a:defRPr"))
    run.set("sz", "1650")
    run.set("b", "1")
    master.background.fill.solid()
    master.background.fill.fore_color.rgb = RGBColor(*PAGE)
    clr = master.element.find(qn("p:clrMap"))
    for key, value in {"bg1": "dk1", "tx1": "lt1", "bg2": "dk2", "tx2": "lt2"}.items():
        clr.set(key, value)
    part = next(r.target_part for r in master.part.rels.values() if r.reltype.endswith("/theme"))
    theme = etree.fromstring(part.blob)
    ns = {"a": A}
    theme.set("name", "Vízerőmű")
    colors = {"dk1": "0C0D0D", "lt1": "ECEEEE", "dk2": "111212", "lt2": "A8ACAC", "accent1": "7FC3E2", "accent2": "DFE3E3", "accent3": "858A8A", "accent4": "454848", "accent5": "AEE2F8", "accent6": "6B6F6F", "hlink": "7FC3E2", "folHlink": "A9ADAD"}
    for name, value in colors.items():
        node = theme.find(f".//a:clrScheme/a:{name}", ns)
        for child in list(node):
            node.remove(child)
        etree.SubElement(node, f"{{{A}}}srgbClr").set("val", value)
    for kind in ("majorFont", "minorFont"):
        theme.find(f".//a:{kind}/a:latin", ns).set("typeface", SANS)
    part._blob = etree.tostring(theme, xml_declaration=True, encoding="UTF-8", standalone=True)
    return keep


LAYOUT = prepare_master()


def alpha(shape, share):
    fill = shape._element.spPr.find(qn("a:solidFill"))
    node = etree.SubElement(fill[0], qn("a:alpha"))
    node.set("val", str(round(share * 100000)))


def paint(shape, fill, share=1.0, line=None):
    shape.shadow.inherit = False
    shape.fill.solid()
    shape.fill.fore_color.rgb = RGBColor(*fill)
    if share < 1:
        alpha(shape, share)
    if line:
        shape.line.color.rgb = RGBColor(*line)
        shape.line.width = Emu(6350)
    else:
        shape.line.fill.background()


def block(slide, rect, name, fill, share=1.0, line=None, radius=0.0, kind=None):
    x, y, w, h = rect
    kind = kind or (MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE)
    shape = slide.shapes.add_shape(kind, emu(x), emu(y), emu(w), emu(h))
    if radius:
        shape.adjustments[0] = min(0.5, radius / min(w, h))
    shape.name = name
    style = shape._element.find(qn("p:style"))
    if style is not None:
        shape._element.remove(style)
    paint(shape, fill, share, line)
    return shape


def write(shape, item, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.MIDDLE, wrap=False, pads=(0, 0)):
    frame = shape.text_frame
    frame.margin_left, frame.margin_right = emu(pads[0]), emu(pads[1])
    frame.margin_top = frame.margin_bottom = 0
    frame.word_wrap = wrap
    frame.vertical_anchor = anchor
    para = frame.paragraphs[0]
    para.alignment = align
    if wrap:
        para.line_spacing = Pt(item["line"] * 0.75)
    run = para.add_run()
    run.text = item["text"]
    font = run.font
    font.size = Pt(round(item["size"] * 0.75 * 4) / 4)
    font.bold = item["bold"]
    font.color.rgb = RGBColor(*rgba(item["color"])[0])
    if item["mono"]:
        font.name = MONO
    run._r.get_or_add_rPr().set("lang", "hu-HU")


def freeform(slide, points, name, close=True, width=None, fill=None, share=1.0):
    fb = slide.shapes.build_freeform(round(points[0][0] * PX), round(points[0][1] * PX), scale=1.0)
    fb.add_line_segments([(round(x * PX), round(y * PX)) for x, y in points[1:]], close=close)
    shape = fb.convert_to_shape()
    shape.name = name
    style = shape._element.find(qn("p:style"))
    if style is not None:
        shape._element.remove(style)
    paint(shape, fill or (0, 0, 0), share)
    if width:
        shape.line.color.rgb = RGBColor(*fill)
        shape.line.width = emu(width)
    return shape


ICONS = {
    "prev": [("fill", [(12, 3), (5.5, 8), (12, 13)]), ("bar", (3.2, 3, 1.7, 10))],
    "next": [("fill", [(4, 3), (10.5, 8), (4, 13)]), ("bar", (11.2, 3, 1.7, 10))],
    "pause": [("bar", (4, 3, 2, 10)), ("bar", (10, 3, 2, 10))],
    "play": [("fill", [(4.5, 2.8), (4.5, 13.2), (13, 8)])],
}


def icon(slide, key, box, color):
    s = box[2] / 16
    made = []
    for kind, v in ICONS[key]:
        if kind == "bar":
            made.append(block(slide, (box[0] + v[0] * s, box[1] + v[1] * s, v[2] * s, v[3] * s), f"Ikon {key}", color, radius=0.8 * s))
        else:
            made.append(freeform(slide, [(box[0] + x * s, box[1] + y * s) for x, y in v], f"Ikon {key}", fill=color))
    return made


def timing(video, ms, loop, trigger=None, bar=None):
    ids = iter(range(1, 60))
    n = lambda: next(ids)
    root, seq, par, inner, eff, cmd = n(), n(), n(), n(), n(), n()
    extra = ""
    if bar:
        a, b, c = n(), n(), n()
        extra = f'''<p:par><p:cTn id="{a}" presetID="22" presetClass="entr" presetSubtype="8" fill="hold" grpId="0" nodeType="withEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="{b}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{bar}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set><p:animEffect transition="in" filter="wipe(left)"><p:cBhvr><p:cTn id="{c}" dur="{ms}"/><p:tgtEl><p:spTgt spid="{bar}"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>'''
    press = ""
    if trigger:
        q, w, e, r, t = n(), n(), n(), n(), n()
        press = f'''<p:seq concurrent="1" nextAc="seek"><p:cTn id="{q}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="{trigger}"/></p:tgtEl></p:cond></p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst><p:par><p:cTn id="{w}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="{e}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="{r}" presetID="2" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="togglePause"><p:cBhvr><p:cTn id="{t}" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="{video}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:nextCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="{trigger}"/></p:tgtEl></p:cond></p:nextCondLst></p:seq>'''
    media = n()
    build = f'<p:bldLst><p:bldP spid="{bar}" grpId="0" animBg="1"/></p:bldLst>' if bar else ""
    repeat = ' repeatCount="indefinite"' if loop else ""
    xml = f'''<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="{root}" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="{seq}" dur="indefinite" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="{par}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="{seq}"/></p:cond></p:stCondLst><p:childTnLst><p:par><p:cTn id="{inner}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="{eff}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="withEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="{cmd}" dur="{ms}" fill="hold"/><p:tgtEl><p:spTgt spid="{video}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>{extra}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>{press}<p:video><p:cMediaNode vol="80000" mute="1"><p:cTn id="{media}"{repeat} fill="hold" display="0"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="{video}"/></p:tgtEl></p:cMediaNode></p:video></p:childTnLst></p:cTn></p:par></p:tnLst>{build}</p:timing>'''
    return etree.fromstring(xml)


def motion(slide, video, ms, loop, trigger, bar, advance):
    root = slide._element
    old = root.find(qn("p:timing"))
    if old is not None:
        root.remove(old)
    move = etree.fromstring(f'<p:transition xmlns:p="{P}" spd="fast" advClick="0"{f" advTm=" + chr(34) + str(advance) + chr(34) if advance else ""}/>')
    anchor = root.find(qn("p:clrMapOvr"))
    if anchor is None:
        anchor = root.cSld
    anchor.addnext(move)
    move.addnext(timing(video, ms, loop, trigger, bar))


def overview(view, load=100, spill=False):
    return f"{view}-u{load}{'-arapaszto' if spill else ''}"


def unit_key(view, unit):
    if view == "kulso" and unit in INSIDE:
        view = "metszet"
    if view == "metszet" and unit == "hallepcso":
        view = "kulso"
    return f"{view}-r-{unit}"


def target(key, act):
    s = SLIDES[key.removesuffix("-play").removesuffix("-end")]
    playing = key.endswith("-play")
    tail = "-play" if playing else ""
    view, phase, unit, load, spill = s["view"], s.get("phase"), s.get("unit"), s["load"], bool(s.get("spill"))
    name, _, arg = act.partition(":")
    if name == "view":
        if arg == view:
            return None
        if phase is not None:
            return f"{arg}-f{phase + 1}{tail}"
        if unit:
            other = f"{arg}-r-{unit}"
            return other if other in SLIDES else overview(arg)
        return f"{arg}-reszek" if s.get("parts") else overview(arg, load, spill)
    if name == "phase":
        return f"{view}-f{arg}{tail}"
    if name in ("prev", "next"):
        now = phase if phase is not None else (0 if name == "prev" else 5)
        return f"{view}-f{(now + (1 if name == 'next' else 5)) % 6 + 1}{tail}"
    if name == "play":
        return None if phase is None else f"{view}-f{phase + 1}{'' if playing else '-play'}"
    if name == "cont":
        return f"{view}-f1" if phase is None and not unit and not s.get("parts") else overview(view)
    if name == "spill":
        return overview(view, load, not spill)
    if name == "load":
        return overview(view, int(arg), spill and not unit)
    if name == "parts":
        return overview(view) if s.get("parts") else f"{view}-reszek"
    if name == "unit":
        return unit_key(view, arg)
    if name == "overview":
        return overview(view)
    raise KeyError(act)


def order():
    out = []
    for view, label in VIEWS.items():
        loop = [f"{view}-f{i}" for i in range(1, 7)]
        rest = [overview(view, l, s) for l in LOADS for s in (False, True) if (l, s) != (100, False)]
        out.append((f"{label}: fázisok", loop + [overview(view)]))
        out.append((f"{label}: automatikus lejátszás", [f"{k}-play" for k in loop] + [overview(view) + "-end"]))
        out.append((f"{label}: terhelés és árapasztó", rest))
        out.append((f"{label}: részegységek", [f"{view}-reszek"] + [f"{view}-r-{u}" for u in UNITS if f"{view}-r-{u}" in SLIDES]))
    return out


POSTERS, SPANS = {}, {}


def media(key):
    if key not in POSTERS:
        buf = io.BytesIO()
        Image.open(CLIPS / f"{key}.jpg").save(buf, "JPEG", quality=84, optimize=True)
        POSTERS[key] = buf.getvalue()
        SPANS[key] = duration(CLIPS / f"{key}.mp4")
    return io.BytesIO(POSTERS[key]), SPANS[key]


made, links = {}, []
NEXT_TIP = {"prev": "Előző fázis", "next": "Következő fázis", "overview": "Teljes kép", "parts": "Részegységek listája", "live": "Az élő modell megnyitása a böngészőben"}


def link(shape, key, act, tip=None):
    if act == "live":
        shape.click_action.hyperlink.address = "vizeromu.html"
        shape._element._nvXxPr.cNvPr.find(qn("a:hlinkClick")).set("tooltip", NEXT_TIP["live"])
        return
    goal = target(key, act)
    if goal and goal != key.removesuffix("-end"):
        links.append((shape, goal, tip or NEXT_TIP.get(act)))


def compose(key):
    base = key.removesuffix("-play").removesuffix("-end")
    s = SLIDES[base]
    playing = key.endswith("-play")
    phase = s.get("phase")
    slide = prs.slides.add_slide(LAYOUT)
    made[key] = slide
    poster, ms = media(s["video"])
    movie = slide.shapes.add_movie(str(CLIPS / f"{s['video']}.mp4"), 0, 0, prs.slide_width, prs.slide_height, poster_frame_image=poster, mime_type="video/mp4")
    movie.name = "Modell (mozgókép)"
    movie._element._nvXxPr.cNvPr.set("descr", f"A vízerőmű mozgó modellje, {VIEWS[s['view']].lower()}")
    if not s.get("unit"):
        for z in ZONES[s["view"]]:
            shape = freeform(slide, z["hull"], f"Kattintható: {z['name']}", share=0.01)
            link(shape, key, f"unit:{z['unit']}", z["name"])
    title = slide.shapes.title
    trigger = bar = None
    for it in s["shapes"]:
        kind, rect = it["kind"], it["rect"]
        if kind == "panel":
            block(slide, rect, f"Panel {it['name']}", (17, 18, 18) if it["name"] != "parts" else (20, 21, 21), 0.9 if it["name"] != "parts" else 1, (46, 48, 48), it["radius"])
        elif kind == "text":
            if it["name"] == "title":
                slide.shapes._spTree.append(title._element)
                title.left, title.top, title.width, title.height = emu(rect[0]), emu(rect[1] - 3), emu(398), emu(rect[3] + 6)
                write(title, {**it, "line": it["size"] * 1.2}, wrap=True)
                continue
            if it["name"] == "card-name" and it["wrap"]:
                rect = [rect[0], rect[1], 328, rect[3]]
            right = it["name"] == "load-out"
            x, y, w, h = rect
            room = (x + w - 145, y - 2, 145, h + 4) if right else (x, y - (0 if it["wrap"] else 2), w + 4 if it["wrap"] else min(w * 1.25 + 16, 1266 - x), h + (4 if it["wrap"] else 4))
            tb = slide.shapes.add_textbox(*(emu(v) for v in room))
            tb.name = {"cap-text": "Magyarázat", "cap-n": "Sorszám"}.get(it["name"], it["text"][:40])
            write(tb, it, PP_ALIGN.RIGHT if right else PP_ALIGN.LEFT, MSO_ANCHOR.TOP if it["wrap"] else MSO_ANCHOR.MIDDLE, it["wrap"])
            tb.text_frame.word_wrap = True
        elif kind == "button":
            act = it["act"]
            _, share = rgba(it["fill"])
            solid = share > 0.5
            fill = blend(it["fill"]) if share > 0 else (0, 0, 0)
            line = blend(it["border"]) if it["border"] else None
            body = block(slide, rect, f"Gomb: {it['text'] or NEXT_TIP.get(act, act)}", fill, 1.0 if share > 0 else 0.01, line, it["radius"])
            item = {**it, "color": it["color"] if solid or act != "play" else "rgb(236,238,238)"}
            mode = None
            if act == "play":
                mode = "pause" if playing or phase is None else "play"
                item["text"] = "Szünet" if mode == "pause" else "Lejátszás"
                body.name = f"Gomb: {item['text']}"
            if item["text"]:
                left = it["align"] in ("left", "start") or act == "play"
                write(body, item, PP_ALIGN.LEFT if left else PP_ALIGN.CENTER, pads=(34 if act == "play" else it["pad"] if left else 0, 0))
            parts = [body]
            if it["icon"]:
                parts += icon(slide, mode or act, it["icon"], rgba(item["color"])[0])
            if act == "play" and phase is None:
                cover = block(slide, rect, "Gomb: Szünet / folytatás", (0, 0, 0), 0.01, None, it["radius"])
                trigger = cover.shape_id
            else:
                for p in parts:
                    link(p, key, act)
        elif kind == "track":
            block(slide, rect, "Fázissáv", (41, 42, 42), radius=1)
            if it["on"]:
                full = block(slide, rect, "Fázis haladása", (238, 241, 241), radius=1)
                bar = full.shape_id if playing else None
        elif kind == "slider":
            x, y, w, h = rect
            mid = y + h / 2
            block(slide, (x, mid - 3, w, 6), "Terhelés sávja", (59, 59, 59), line=(133, 133, 133), radius=3)
            at = x + 8 + (w - 16) * it["share"]
            block(slide, (x, mid - 3, max(6, at - x), 6), "Terhelés szintje", (230, 234, 234), radius=3)
            block(slide, (at - 8, mid - 8, 16, 16), "Terhelés gombja", (230, 234, 234), kind=MSO_SHAPE.OVAL)
            for i, load in enumerate(LOADS):
                zone = block(slide, (x + w * i / 3, y - 1, w / 3, h + 2), f"Terhelés {load}%", (0, 0, 0), 0.01)
                link(zone, key, f"load:{load}", f"Terhelés: {load}%")
    motion(slide, movie.shape_id, ms, not playing, trigger, bar, ms if playing else None)


SECTIONS = order()
for _, keys in SECTIONS:
    for key in keys:
        compose(key)
for shape, goal, tip in links:
    shape.click_action.target_slide = made[goal]
    if tip:
        shape._element._nvXxPr.cNvPr.find(qn("a:hlinkClick")).set("tooltip", tip)

ids = {}
for node, slide in zip(prs.slides._sldIdLst, prs.slides):
    ids[slide.slide_id] = node.get("id")
root = prs.part._element
ext_list = root.find(qn("p:extLst"))
if ext_list is None:
    ext_list = etree.SubElement(root, qn("p:extLst"))
sections = "".join(f'<p14:section name="{name}" id="{{{i:08X}-0000-4000-8000-000000000000}}"><p14:sldIdLst>{"".join(f"<p14:sldId id={chr(34)}{made[k].slide_id}{chr(34)}/>" for k in keys)}</p14:sldIdLst></p14:section>' for i, (name, keys) in enumerate(SECTIONS, 1))
ext_list.insert(0, etree.fromstring(f'<p:ext xmlns:p="{P}" uri="{{521415D9-36F7-43E2-AB2F-B90AF26B5E84}}"><p14:sectionLst xmlns:p14="{P14}">{sections}</p14:sectionLst></p:ext>'))

for rel in prs.part.rels.values():
    if rel.reltype.endswith("/presProps"):
        props = etree.fromstring(rel.target_part.blob)
        for old in props.findall(qn("p:showPr")):
            props.remove(old)
        show = etree.fromstring(f'<p:showPr xmlns:p="{P}" xmlns:a="{A}" useTimings="1"><p:present/><p:sldAll/><p:penClr><a:srgbClr val="7FC3E2"/></p:penClr><p:extLst><p:ext uri="{{2FDB2607-1784-4EEB-B798-7EB5836EED8A}}"><p14:showMediaCtrls xmlns:p14="{P14}" val="0"/></p:ext></p:extLst></p:showPr>')
        props.insert(0, show)
        rel.target_part._blob = etree.tostring(props, xml_declaration=True, encoding="UTF-8", standalone=True)

prs.save(OUT)
print(OUT, len(prs.slides), "dia", len(links), "hivatkozás", f"{Path(OUT).stat().st_size / 1e6:.1f} MB")
