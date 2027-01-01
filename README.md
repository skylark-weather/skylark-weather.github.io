# Skylark Weather

The weather in plain words, with official UK warnings first. A web page: no account, no adverts, no tracking.

- `app.js` is the page, `logic.js` turns numbers into words, `test.js` checks them (`node test.js`).
- `fetch_warnings.py` saves the Met Office warnings every half hour, because browsers may not read that feed directly.
  If it stops for 3 hours, the app says it could not check, and links to the Met Office.
- To put it online: Settings, Pages, Source: **GitHub Actions**. Then run "Publish app and warnings" in Actions.

Forecasts: [Open-Meteo](https://open-meteo.com/), free for non-commercial use. Weather warnings: Met Office, Crown copyright.
Flood data: Environment Agency, Open Government Licence. Font: Figtree, SIL Open Font License.
