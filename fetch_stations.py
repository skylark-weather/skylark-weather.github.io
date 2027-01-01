"""Saves which Met Office stations saw snow or sleet in their newest hour as stations.json.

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
    """The last snow or sleet in one station's file, or None. Codes are like -SN, SHSN and RASN; BLSN is only blown about."""
    for row in reversed(list(csv.DictReader(io.StringIO(text), delimiter="|"))):
        code = row[WEATHER] or ""
        if re.search(r"(?<!BL)(?<!DR)SN", code) and row[TEMP]:
            name = re.sub(r"( No ?\d+)?( B)? Automatic Weather Station$", "", row["name"])
            return {"name": name, "lat": float(row["latitude"]), "lon": float(row["longitude"]), "time": row["timestep"],
                    "what": "sleet" if re.search("RA|DZ", code) else "snow", "temp": round(float(row[TEMP]), 1)}


def newest():
    since = datetime.now(timezone.utc) - timedelta(minutes=100)
    files = re.findall(r"<Key>(\d[^<]+\.csv)</Key>", get(f"?list-type=2&start-after={since:%Y%m%d%H%M}"))
    last = max(f.split("/")[0] for f in files)
    return [f for f in files if f.startswith(last)]


if __name__ == "__main__":
    files = newest()
    with ThreadPoolExecutor(16) as pool:
        seen = [r for r in pool.map(lambda f: report(get(f)), files) if r]
    Path(sys.argv[1]).write_text(json.dumps(seen))
    print(len(files), "stations read,", len(seen), "saw snow or sleet")
