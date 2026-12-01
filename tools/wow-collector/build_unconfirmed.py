"""Build src/components/wow-rogue-bis/data/unconfirmed.json from data/wowhead_unconfirmed.json.

Offline and deterministic: keeps only the ids present in the catalogue
(src/components/wow-rogue-bis/data/items/<slot>.json), sorted ascending.
Run after build_multiclass.py (catalogue changes) or a new unconfirmed crawl.
Usage: python3 build_unconfirmed.py [items_dir] [dest_file]
"""
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
APP_DATA = os.path.join(ROOT, "src", "components", "wow-rogue-bis", "data")
SRC = os.path.join(HERE, "data", "wowhead_unconfirmed.json")


def main() -> None:
    items_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(APP_DATA, "items")
    dest = sys.argv[2] if len(sys.argv) > 2 else os.path.join(APP_DATA, "unconfirmed.json")

    with open(SRC, encoding="utf-8") as fh:
        raw = json.load(fh)

    catalog: set[int] = set()
    for path in sorted(glob.glob(os.path.join(items_dir, "*.json"))):
        if os.path.basename(path) == "index.json":
            continue
        with open(path, encoding="utf-8") as fh:
            catalog.update(int(it["id"]) for it in json.load(fh))

    wanted = {int(i) for i in raw["unconfirmed"]}
    ids = sorted(wanted & catalog)
    out = {
        "source": raw.get("source", "wowhead.com/forever"),
        "collectedAt": raw.get("collectedAt"),
        "note": "ids absent from this list were confirmed or not covered by the crawl",
        "ids": ids,
    }
    with open(dest, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    print(f"unconfirmed: {len(wanted)} crawled, {len(ids)} in catalogue -> {os.path.relpath(dest, ROOT)}")


if __name__ == "__main__":
    main()
