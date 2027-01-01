"""Saves the Met Office UK warnings as warnings.json, because browsers may not read the feed directly."""
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

FEED = "https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/UK"
TEXT = re.compile(r"^(?P<title>(?P<level>Yellow|Amber|Red) warning of .+?) affecting (?P<region>.+?): "
                  r"(?P<areas>.+) valid from (?P<start>.+?) to (?P<end>.+)$", re.S)


def read(xml):
    """One entry per warning. Text we cannot read is an error: it must never look like 'no warnings'."""
    found = {}
    for item in ET.fromstring(xml).iter("item"):
        m = TEXT.match(" ".join(item.findtext("description").split()))
        if not m:
            raise ValueError("Cannot read warning: " + item.findtext("description"))
        when = [re.sub(r"^(\d\d)(\d\d)", r"\1:\2", m[k]) for k in ("start", "end")]
        # The feed repeats a warning for each region it touches.
        w = found.setdefault((m["title"], *when), {"title": m["title"], "level": m["level"].lower(),
                             "from": when[0], "to": when[1], "regions": [], "areas": []})
        w["regions"].append(m["region"])
        w["areas"] += m["areas"].split(", ")
    return sorted(found.values(), key=lambda w: ["red", "amber", "yellow"].index(w["level"]))


if __name__ == "__main__":
    with urllib.request.urlopen(FEED, timeout=30) as r:
        items = read(r.read())
    Path(sys.argv[1]).write_text(json.dumps(
        {"checked": datetime.now(timezone.utc).isoformat(timespec="seconds"), "items": items}))
    print(len(items), "warnings saved")
