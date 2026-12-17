# CoolParcel GeoJSON v1

An ordinary GeoJSON FeatureCollection carries one additional `coolparcel` member describing the local frame and planning rules. Each feature has a `properties.layer` and a zero-based `properties.id`. IDs are consecutive **within their own layer**. Order in the array is immaterial. Unknown properties are dropped on import.

Coordinates are pairs of longitude and latitude in degrees. CoolParcel projects locally using a spherical radius of 6,371,008.8 m. East is positive x, south is positive y. Longitude is scaled by the cosine of the center latitude. Author within ±50 km on each axis and within ±80° center latitude. Avoid crossing the antimeridian. Explicit road lengths, rather than distances measured from the display, supply travel costs.

| Layer | Geometry | Other required properties |
| --- | --- | --- |
| `node` | Point | optional `name` |
| `road` | LineString, exactly two points | `a` and `b` reference distinct node IDs. `name`, `meters` 1–20000, `shade` percent 0–100, `wait` seconds 0–300, `open`, `stairs` boolean, `type` street, path, avenue or bridge |
| `area` | Point | `node`, `name`, `people` 1–10000, `speed` 40–220 cm/s, `priority` boolean, `stepFree` boolean meaning a step-free route **is required** |
| `site` | Point | `node`, `name`, `capacity` 1–40000, `price` 0 for existing or 1–100 for candidate, `kind` book, school, gym, hall, market, gallery or park, `open`, `stepFree` boolean meaning the site **offers** step-free entry |

Point features must agree with their referenced node to within half a meter. Road vertices are checked against `a` then `b` and must be over 20 cm apart. Roads carry traffic in both directions. Split polylines at junctions before importing. Disconnected components are legal. Names contain 1–40 characters and no control codes.

- `open` is a three-bit integer mask. Bits 0, 1, 2 represent noon, intense sun, works. `7` means always open, `3` closes during works, `0` disables a feature.
- `rules.scene` selects 0, 1 or 2. `walk` is 60–3600 seconds, `sun` 30–3600 index seconds. `weight` is the solar cost percentage, 0–100. `prioritize` switches the secondary priority-group objective.
- `budget` is 0–500 points, `limit` 0–3 additions. `selected` is a bit mask over **all site IDs**. Bit `j` may be on only when site `j` is a candidate available in at least one scenario. The selected subset must obey both caps. A candidate closed only in the active scene still costs its full price.
- All scalar counts are integers. Use JSON booleans for flags. A project holds 2–1,150 nodes, 1–3,200 roads, 1–64 areas, 1–24 sites including at most 12 candidates, and at most 40,000 residents. The importer accepts up to 3 MiB.

## Minimal reproducible example

Save as UTF-8 and import it. At 100 cm/s this route takes 110 seconds, including ten seconds of waiting. At 50% shade it costs 66 exposure seconds. Capacity restricts coverage to 15 of 20 residents.

```json
{
  "type": "FeatureCollection",
  "coolparcel": {
    "version": 1,
    "name": "One block",
    "synthetic": true,
    "center": { "lon": 0, "lat": 0 },
    "rules": {
      "walk": 180, "sun": 70, "weight": 50,
      "prioritize": true, "scene": 0,
      "budget": 0, "limit": 0, "selected": 0
    }
  },
  "features": [
    {
      "type": "Feature",
      "properties": { "layer": "node", "id": 0 },
      "geometry": { "type": "Point", "coordinates": [0, 0] }
    },
    {
      "type": "Feature",
      "properties": { "layer": "node", "id": 1 },
      "geometry": { "type": "Point", "coordinates": [0.0009, 0] }
    },
    {
      "type": "Feature",
      "properties": {
        "layer": "road", "id": 0, "a": 0, "b": 1, "name": "Lane",
        "meters": 100, "shade": 50, "wait": 10, "open": 3,
        "stairs": false, "type": "street"
      },
      "geometry": { "type": "LineString", "coordinates": [[0, 0], [0.0009, 0]] }
    },
    {
      "type": "Feature",
      "properties": {
        "layer": "area", "id": 0, "node": 0, "name": "North",
        "people": 20, "speed": 100, "priority": true, "stepFree": true
      },
      "geometry": { "type": "Point", "coordinates": [0, 0] }
    },
    {
      "type": "Feature",
      "properties": {
        "layer": "site", "id": 0, "node": 1, "name": "Reading room",
        "capacity": 15, "price": 0, "kind": "book", "open": 7, "stepFree": true
      },
      "geometry": { "type": "Point", "coordinates": [0.0009, 0] }
    }
  ]
}
```

In scene 1 the same trip exceeds the exposure cap. In scene 2 the street is closed. Both scenarios therefore cover zero people, for different reasons. A route export omits unused trips and uses a single Point when a site is at a community's node. To restore the full graph use **Project** export.
