"""Private, offline browser fixture. © OpenStreetMap contributors, July 2012.

Use only the pinned GraphHopper test extract documented in street-qa.md.
Emit local inputs for the road/building tile adapter and the Overpass mock.
No addresses, authors or account metadata. No coastline or relation inference.
"""
import gzip
import hashlib
import json
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

digest = "cca67724618cf38c2e8ff39082b19daa03a66b0725a5025515feb0fc678dcdfa"
with Path(sys.argv[1]).open("rb") as source:
    data = source.read(400000)
if hashlib.sha256(data).hexdigest() != digest:
    raise SystemExit("Expected the July 2012 GraphHopper Monaco test extract")
root = ET.fromstring(gzip.decompress(data))
coords = {}
layers = defaultdict(list)
elements = []


def feature(layer, properties, kind, points):
    layers[layer].append(dict(type="Feature", id=len(layers[layer]) + 1,
                              properties=properties, geometry=dict(type=kind, coordinates=points)))


def tags(element):
    return {entry.get("k"): entry.get("v") for entry in element.findall("tag")}


for node in root.findall("node"):
    lon, lat = float(node.get("lon")), float(node.get("lat"))
    coords[node.get("id")] = [lon, lat]
    if tags(node).get("natural") == "tree":
        elements.append(dict(type="node", id=int(node.get("id")), lon=lon, lat=lat, tags={"natural": "tree"}))

paths = {"pedestrian", "steps", "footway", "cycleway", "path"}
for way in root.findall("way"):
    t = tags(way)
    points = [coords.get(entry.get("ref")) for entry in way.findall("nd")]
    if len(points) < 2 or None in points:
        continue
    closed = len(points) > 3 and points[0] == points[-1]
    if closed and "building" in t:
        feature("building", {}, "Polygon", [points])
    if closed and t.get("leisure") in {"park", "garden", "stadium", "pitch"}:
        feature("landuse", {"class": t["leisure"]}, "Polygon", [points])
    road = t.get("highway")
    if road and t.get("area") != "yes" and not t.get("tunnel"):
        group = "path" if road in paths else "primary" if road in {"primary", "secondary"} else "minor"
        props = {"class": group, "subclass": road}
        props.update({k: t[k] for k in ("bridge", "service", "access", "foot") if k in t})
        feature("transportation", props, "LineString", points)
        if t.get("name"):
            feature("transportation_name", {**props, "name": t["name"]}, "LineString", points)
    if (road in paths | {"service", "living_street"} or t.get("barrier") in {"wall", "fence"}
            or t.get("leisure") == "garden" or t.get("building") == "church"
            or (t.get("building") == "yes" and t.get("amenity") == "place_of_worship")):
        fields = ["highway", "access", "foot", "area", "service", "barrier", "height",
                  "leisure", "building", "amenity", "religion", "bridge", "tunnel"]
        elements.append(dict(type="way", id=int(way.get("id")), tags={k: t[k] for k in fields if k in t},
                             geometry=[dict(lon=x, lat=y) for x, y in points]))

json.dump(dict(layers=layers, elements=elements), sys.stdout, separators=(",", ":"))
