import sys
from collections import deque

from pptx import Presentation
from pptx.oxml.ns import qn

prs = Presentation(sys.argv[1])
slides = list(prs.slides)
number = {s.slide_id: i for i, s in enumerate(slides, 1)}
graph, faults = {}, []
for i, slide in enumerate(slides, 1):
    goals = set()
    ids = [int(n.get("id")) for n in slide._element.iter(qn("p:cNvPr"))]
    if len(ids) != len(set(ids)):
        faults.append(f"{i}: ismétlődő alakzatazonosító")
    for ref in slide._element.iter(qn("p:spTgt")):
        if int(ref.get("spid")) not in ids:
            faults.append(f"{i}: az időzítés hiányzó alakzatra mutat")
    for sp in slide.shapes:
        if sp.left < -10 or sp.top < -10 or sp.left + sp.width > prs.slide_width + 10 or sp.top + sp.height > prs.slide_height + 10:
            faults.append(f"{i}: kilóg a diáról: {sp.name}")
        try:
            goal = sp.click_action.target_slide
        except (AttributeError, TypeError, ValueError):
            continue
        if goal is not None:
            goals.add(number[goal.slide_id])
    graph[i] = goals
seen, queue = {1}, deque([1])
while queue:
    for g in graph[queue.popleft()] - seen:
        seen.add(g)
        queue.append(g)
print("diák", len(slides), "hivatkozások", sum(map(len, graph.values())), "legkevesebb egy dián", min(map(len, graph.values())))
print("gombokkal el nem érhető:", sorted(set(graph) - seen))
print("hibák:", faults[:20] or "nincs")
