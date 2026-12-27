<div align="center">

<img src="site/calimoto/icon.svg" width="112" height="112" alt="">

# Mosa Rides

**Your Calimoto rides in Home Assistant.**

See your last ride, lifetime totals and bikes on your own dashboard.<br>
Or download every ride as GPX and keep it.

![Home Assistant custom integration](https://img.shields.io/badge/Home_Assistant-custom_integration-d9202e?logo=homeassistant&logoColor=white&labelColor=24292f)
![Your account: read-only](https://img.shields.io/badge/your_account-read--only-d9202e?labelColor=24292f)

[Install](#-install) · [Download your rides](#-download-your-rides) · [Privacy](#-privacy)

</div>

---

## 🏍️ What you get

| In Home Assistant | |
|---|---|
| **Last ride** | Name, date, distance, duration, speed, climb and a map picture |
| **Lifetime totals** | Distance, riding time, rides and planned routes, with long-term statistics |
| **Garage** | A device for each bike, with its type, build year, colour and picture |
| **History** | One button fills in the graphs from before you installed it |

New rides show up within half an hour. You can switch off anything you don't want to sync.

## 🏠 Install

1. [Open this repository in your Home Assistant](https://my.home-assistant.io/redirect/hacs_repository/?owner=ThijsZijdel&repository=ha-calimoto&category=integration) and download it there.
2. Restart Home Assistant.
3. [Add Mosa Rides](https://my.home-assistant.io/redirect/config_flow_start/?domain=calimoto) and sign in with
   your Calimoto account.

Mosa Rides requires Home Assistant 2026.10 or newer. Use Marketplace on 2026.11 and newer, or
[HACS](https://www.hacs.xyz) on 2026.10. You can also unzip the integration from [Releases](https://github.com/ThijsZijdel/ha-calimoto/releases/latest)
in your Home Assistant configuration directory.

The [integration guide](home-assistant/README.md) lists every entity and has example dashboard cards.

## 📥 Download your rides

You don't need Home Assistant for this, only [Node](https://nodejs.org) 22.18 or newer.

```bash
npm install
npm run login      # asks for your Calimoto email and password
npm run download   # saves everything to ./out
```

You get GPX files for rides with usable GPS points in `out/gpx`, and your rides, routes, bikes and
profile as JSON in `out/data`. Repeat saves are skipped by default. To include them, run
`npm run download -- --keep-repeats`. The separate Roads bundle also skips tracks with missing
dates or a large difference between reported and GPS distance. If a download fails, rerun it to
reuse cached geometry. The preview keeps the last complete export until the next one is ready.

To look through the result on a map, start the preview app. It needs Node 24:

```bash
cd preview
npm install
npm run dev
```

The preview opens locally at `http://127.0.0.1:4331` and reads `out/data` automatically. If you
used `--out`, set `CALIMOTO_EXPORT_DIR` to the export directory that contains `data`. The static
preview build leaves out local exports.

## 🔒 Privacy

- Each sign-in sends your password to Calimoto. The integration stores the session token in Home
  Assistant. The CLI writes it to a local `tokens.json` with owner-only permissions.
- Your rides go straight from Calimoto to you. Nothing is sent to Mosa.
- Apart from signing in, it only reads. It can't change or delete anything in your account.
- GPX files and map pictures show where you live and ride. Think before you share them.
- The preview draws routes without fetching map tiles by default. If you enable online imagery, OpenStreetMap
  receives tile requests based on the displayed area and bike images load from their original host.

## 🛠️ Development

```
custom_components/   the integration
home-assistant/      its guide and tests
src/                 the API client and the ride downloader
preview/             a local app for browsing a download
site/                the page at apps.mosa.sh/calimoto
```

```bash
npm test
npm run typecheck
```

To release a version, update the integration manifest, CLI package and lockfile, and landing page
download link. After committing, run `site/build.sh` to package the integration. Push and attach the
ZIP to the GitHub release for the matching tag.

Mosa Rides is available under the [MIT License](LICENSE).

---

<div align="center">

Made by Mosa for riders who use Calimoto. Not a Calimoto product.<br>
It uses the same service as the Calimoto app, so it can break when they change it.

</div>
