"""Saves the newest hour from every Met Office station, its temperature and any snow or sleet, as stations.json.

Done once here for everyone, so no visitor has to download 260 files or say where they are.
"""
import csv
import io
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

STORE = "https://met-office-land-observations-data.s3.eu-west-2.amazonaws.com/"
WEATHER = "present_weather_1_minute_10_minute_weighted_mean"
TEMP = "air_temperature_near_surface_1_minute_mean"


def get(path):
    with urllib.request.urlopen(STORE + path, timeout=30) as r:
        return r.read().decode()


def report(text):
    """The last snow or sleet in one station's file, else its newest temperature, or None. Codes are like -SN, SHSN and RASN; BLSN is only blown about."""
    rows = [r for r in csv.DictReader(io.StringIO(text), delimiter="|") if r[TEMP]]
    snowy = [r for r in rows if re.search(r"(?<!BL)(?<!DR)SN", r[WEATHER] or "")]
    if rows:
        row = (snowy or rows)[-1]
        name = re.sub(r"( No ?\d+)?( B)? Automatic Weather Station$", "", row["name"])
        return {"name": name, "lat": float(row["latitude"]), "lon": float(row["longitude"]), "time": row["timestep"],
                "what": ("sleet" if re.search("RA|DZ", row[WEATHER]) else "snow") if snowy else None, "temp": round(float(row[TEMP]), 1)}


def newest(files):
    """Each station's newest full hour. Names start published_from_to, and some stations also send a one-minute file later."""
    in_order = sorted(files, key=lambda f: (f[:12], -int(f[13:25])))
    return list({f.split("/")[1].split("_automatic_")[0]: f for f in in_order}.values())


def recent():
    since = datetime.now(timezone.utc) - timedelta(minutes=130)
    return re.findall(r"<Key>(\d[^<]+\.csv)</Key>", get(f"?list-type=2&start-after={since:%Y%m%d%H%M}"))


if __name__ == "__main__":
    files = newest(recent())
    with ThreadPoolExecutor(16) as pool:
        seen = [r for r in pool.map(lambda f: report(get(f)), files) if r]
    Path(sys.argv[1]).write_text(json.dumps(seen))
    print(len(files), "stations read,", sum(bool(s["what"]) for s in seen), "saw snow or sleet")
