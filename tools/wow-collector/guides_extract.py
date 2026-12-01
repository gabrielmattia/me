"""Extract pre-raid BiS lists from wowforeverbislist.com spec pages into data/guides_wfbis.json.

Input: data/wfbis_html/<class>_<spec>.html (pages /preraid/<class>/<spec>/ saved by the analyst
on 2026-11-17). Each list item looks like
  <li>Head: <a href=".../item=22267">Spellweaver's Turban</a> (Drop: General Drakkisath (Blackrock Spire)),
      enchant: X, alternatives: Virtuous Cowl (Vendor), Crimson Felt Hat (Drop: Magistrate Barthilas (Stratholme))</li>
The BiS pick carries its item id; alternatives only have a name (resolved by name in the build).
"""
import glob, html, json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "data", "wfbis_html")
URL = "https://wowforeverbislist.com/preraid/{cls}/{spec}/"
WOWGG_SRC = os.path.join(HERE, "data", "wowgg_html")
WOWGG_URL = "https://wow.gg/guides/wow-forever-{slug}"
# guide spec slug -> data/class-specs.json spec id
SPEC_ID = {"feral-dps": "feral-cat", "feral-tank": "feral-bear", "sv-weave": "survival-weave",
           "holy-shock": "retribution-holy-shock", "feral": "feral-cat"}


def split_top(s):
    """Split on commas that are not inside parentheses."""
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip()); cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


def name_and_source(s):
    m = re.match(r"^(.*?)\s*\((.*)\)\s*$", s)
    return (m.group(1).strip(), m.group(2).strip()) if m else (s.strip(), None)


def parse_page(path):
    cls, spec = os.path.basename(path)[:-5].split("_", 1)
    t = open(path, encoding="utf-8", errors="replace").read()
    main = t[t.find("<main"): t.find("</main>")]
    rows = []
    faction = "Alliance"
    for seg in re.split(r"(<h2[^>]*>.*?</h2>)", main):
        if seg.startswith("<h2"):
            h = re.sub(r"<[^>]+>", "", seg)
            if "Horde" in h:
                faction = "Horde"
            continue
        for li in re.findall(r"<li>(.*?)</li>", seg, re.S):
            m = re.match(r'^([A-Za-z ]+): <a href="https://www\.wowhead\.com/forever/item=(\d+)">(.*?)</a>\s*(.*)$', li, re.S)
            if not m:
                continue
            slot, iid, name, rest = m.group(1), int(m.group(2)), html.unescape(m.group(3)), html.unescape(re.sub(r"<[^>]+>", "", m.group(4)))
            parts = split_top(rest)
            src = None
            if parts and parts[0].startswith("("):
                src = parts[0][1:-1]
            ref = URL.format(cls=cls, spec=spec)
            rows.append({"class": cls, "spec": SPEC_ID.get(spec, spec), "guide": "wfbis", "slot": slot, "id": iid, "name": name, "source": src,
                         "rank": "bis", "faction": faction, "ref": ref})
            for p in parts:
                if p.startswith("alternatives:"):
                    alts = split_top(p[len("alternatives:"):])
                    for a in alts:
                        n, s = name_and_source(a)
                        rows.append({"class": cls, "spec": SPEC_ID.get(spec, spec), "guide": "wfbis", "slot": slot, "id": None, "name": n, "source": s,
                                     "rank": "alt", "faction": faction, "ref": ref})
    return rows


LINK = re.compile(r"\[([^\]]+)\]\(https://www\.wowhead\.com/forever/(item|npc|quest|spell|zone|object)=(\d+)\)")


def md_text(s):
    return LINK.sub(lambda m: m.group(1), s).replace("**", "").strip()


def parse_wowgg(path):
    """wow.gg pages (Next.js) embed the guide as markdown: '| Slot | [Item](.../item=ID) | Source | Alternatives |'."""
    slug = os.path.basename(path)[:-5]
    spec, cls = slug.rsplit("-", 1)
    t = open(path, encoding="utf-8", errors="replace").read().replace("\\n", "\n")
    rows, ref = [], WOWGG_URL.format(slug=slug)
    for line in t.split("\n"):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 3 or cells[0] in ("Slot", "---"):
            continue
        m = LINK.match(cells[1])
        if not m or m.group(2) != "item":
            continue
        src = md_text(cells[2]) if len(cells) > 2 else None
        quest = re.search(r"Quest \[([^\]]+)\]", cells[2])
        npcs = [x.group(1) for x in LINK.finditer(cells[2]) if x.group(2) == "npc"]
        bold = re.findall(r"\*\*([^*]+)\*\*", cells[2])
        base = {"class": cls, "spec": SPEC_ID.get(spec, spec), "guide": "wowgg", "slot": cells[0], "faction": None, "ref": ref,
                "source": src, "sourceQuest": quest.group(1) if quest else None, "sourceNpc": npcs[0] if npcs else None,
                "sourceBold": bold}
        rows.append({**base, "id": int(m.group(3)), "name": html.unescape(m.group(1)), "rank": "bis"})
        if len(cells) > 3:
            for a in LINK.finditer(cells[3]):
                if a.group(2) == "item":
                    rows.append({**base, "id": int(a.group(3)), "name": html.unescape(a.group(1)), "rank": "alt",
                                 "source": None, "sourceQuest": None, "sourceNpc": None, "sourceBold": []})
    return rows


def main():
    rows = []
    for f in sorted(glob.glob(os.path.join(SRC, "*.html"))):
        rows += parse_page(f)
    json.dump(rows, open(os.path.join(HERE, "data", "guides_wfbis.json"), "w"), ensure_ascii=False, indent=0)
    print("wfbis rows", len(rows), "bis", sum(r["rank"] == "bis" for r in rows),
          "distinct bis ids", len({r["id"] for r in rows if r["id"]}), "alt names", len({r["name"] for r in rows if r["rank"] == "alt"}))
    rows = []
    for f in sorted(glob.glob(os.path.join(WOWGG_SRC, "*.html"))):
        rows += parse_wowgg(f)
    json.dump(rows, open(os.path.join(HERE, "data", "guides_wowgg.json"), "w"), ensure_ascii=False, indent=0)
    print("wowgg rows", len(rows), "pages", len({r["ref"] for r in rows}), "bis", sum(r["rank"] == "bis" for r in rows),
          "distinct ids", len({r["id"] for r in rows}))


if __name__ == "__main__":
    main()
