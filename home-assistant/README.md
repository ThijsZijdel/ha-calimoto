# Mosa Rides for Home Assistant

An integration by Mosa that shows your own Calimoto rides, garage and premium status. It only
reads: apart from signing in, it never sends anything to your account.

Mosa Rides works with Calimoto, but is not a Calimoto product.

## Install

1. [Open the repository in Home Assistant](https://my.home-assistant.io/redirect/hacs_repository/?owner=ThijsZijdel&repository=ha-calimoto&category=integration).
   Use Marketplace on 2026.11 and newer, or [HACS](https://www.hacs.xyz) on 2026.10. To install
   manually on 2026.10 or newer, unzip the package from [Releases](https://github.com/ThijsZijdel/ha-calimoto/releases/latest)
   in the folder that holds your `configuration.yaml`.
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration**, search for **Mosa Rides**,
   and sign in with your Calimoto account.

Your password is sent to Calimoto once and isn't stored. Home Assistant keeps the session token it
gets back. If Calimoto stops accepting that token, Home Assistant asks for your password again.
Removing the integration deletes the token from Home Assistant but doesn't end the session at
Calimoto.

## What you get

**Calimoto** (your account)

| Entities | Notes |
|---|---|
| Last ride name, date, distance, duration, max speed, avg speed, ascent, descent, region | The name also has the share link, track type and recording device as attributes |
| Last ride map | Calimoto's own map picture of the ride. It shows where you rode, so mind who can see the dashboard |
| Total distance, total duration, ride count | Lifetime totals, with long-term statistics |
| Route count | Planned routes |
| Premium, premium expiry, premium type | |
| Rebuild history | A button, see below |

**One device per bike**, with its brand and model, and the type, build year, colour and picture.

Rides you uploaded as GPX files and repeat saves of the same recording don't count, so the totals
are lower than Calimoto's own ride list. Calimoto doesn't say which bike a ride was on, so there's no
distance per bike.

Home Assistant checks Calimoto every 30 minutes per account. With everything enabled, a typical
check reads your account, checks for ride changes, counts planned routes, and fetches your bikes
in one request if you have any. It downloads the ride list when it first connects or when the
list changes. To check after a ride, call `homeassistant.update_entity` on a Calimoto entity.

## Choose what to sync

Everything is synced by default. To leave something out, such as your max speed, go to **Settings →
Devices & services → Mosa Rides**, click the gear icon and untick it.

- Its entity is disabled. Tick it again to resume syncing with the same entity ID and settings.
- When any ride entity is enabled, Home Assistant uses the date, distance and recording device to
  recognise GPX uploads and repeat saves. Premium details come along with your account.
- What Home Assistant recorded earlier isn't erased. To do that, use the `recorder.purge_entities`
  action.

## Fill in the past

Home Assistant only counts from the day you install the integration, so graphs of the totals start
out flat. Press **Rebuild history** on the Calimoto device to fill in the growth from before that,
using the date of every ride and planned route. It takes a few seconds.

- Wait about 10 minutes after installing, until Home Assistant has recorded the sensors once.
- If Recorder has no statistics for a sensor, the rebuild reports which sensor it skipped.
- It replaces the long-term statistics of the total distance, total duration, ride count and route
  count. Nothing changes at Calimoto, and other sensors aren't touched.
- New rides are added by themselves. Press it again after deleting an old ride at Calimoto, or after
  a ride was uploaded much later than you rode it, to put the change on the right date.
- The past shows up in statistics graphs, not in the logbook or in a card's recent history.

## Example cards

The last ride at a glance:

```yaml
type: picture-entity
entity: image.calimoto_last_ride_map
name: Last ride
show_state: false
```

Distance per month, over the last two years:

```yaml
type: statistics-graph
title: Distance per month
chart_type: bar
period: month
days_to_show: 730
stat_types: [change]
entities: [sensor.calimoto_total_distance]
```

The total growing over time:

```yaml
type: statistics-graph
title: Total distance
chart_type: line
period: day
days_to_show: 730
stat_types: [state]
entities: [sensor.calimoto_total_distance]
```

## Development

The tests use a fake Calimoto account with invented data. They need Python 3.14:

```bash
pip install -r requirements-test.txt
```

```bash
python -m pytest
```
