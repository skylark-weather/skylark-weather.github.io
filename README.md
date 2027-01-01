# Skylark Weather

The weather in plain words, with official UK warnings first. A web page: no account, no adverts, no tracking.

- `app.js` is the page, `logic.js` turns numbers into words, `test.js` checks them (`node test.js`).
- `guide.js` is the first-time guide.
- `radar.js` draws the rain radar straight from the Met Office open data store, and lightning from the EUMETSAT satellite map service. `soon.js` compares two radar pictures to see if rain or snow is heading for the town, and raises the forecast's chance if so. `hdf5.js` is [jsfive](https://github.com/usnistgov/jsfive), which unpacks it; `land.js` is the coastline.
- `fetch_warnings.py` saves the Met Office warnings every half hour, because browsers may not read that feed directly.
  If it stops for 3 hours, the app says it could not check, and links to the Met Office.
- To put it online: Settings, Pages, Source: **GitHub Actions**. Then run "Publish app and warnings" in Actions.

Forecasts: [Open-Meteo](https://open-meteo.com/), free for non-commercial use. Weather warnings: Met Office, Crown copyright.
Flood data: Environment Agency, Open Government Licence. Rain radar: Met Office, Crown copyright, CC BY-SA 4.0. Lightning: contains modified EUMETSAT Meteosat data, CC BY 4.0. Weather station readings: Met Office land observations, Crown copyright, CC BY-SA 4.0, gathered by `fetch_stations.py`. UK towns (`towns.json`): GeoNames, CC BY 4.0. Coastline: Natural Earth. Font: Figtree, SIL Open Font License.
