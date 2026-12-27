# Agent-Dashboard

A small web page that runs a group of agents and shows what each one is doing.

```
Coordinator -> 8 regional agents (54 cities) -> Summary
```

Results appear as temperature pins on a globe you can turn, zoom and tap.

The agents are fixed scripts, not AI. They run in your browser while the page is open.
Tap any box to see its steps, timings, errors and the raw data it received.

## Put it online

1. On GitHub, open **Settings > Pages**.
2. Under **Build and deployment**, set the source to **Deploy from a branch**.
3. Choose the branch and **/ (root)**, then **Save**.

The page appears at https://ludaw1.github.io/Agent-Dashboard/ after a minute or two.

## Add an agent

Edit `agents.config.js`. For another city, add a line with its name, latitude and
longitude to a region. For another region, copy a whole block. The globe and the
summary pick it up by themselves.
For a new kind of work, add a type to `agent-types.js`.

## Files

| File | What it does |
|---|---|
| `agents.config.js` | Which agents exist and what order they run in |
| `agent-types.js` | What each kind of agent does |
| `engine.js` | Runs agents, records steps, handles failures and retries |
| `globe.js` | Draws the globe and its pins |
| `vendor/` | Map shapes (Natural Earth, through world-atlas) and map maths (d3-geo, topojson-client) |
| `app.js`, `index.html`, `styles.css` | The page |

## Good to know

- After changing any file, raise every `v=2` in `index.html` to the next number, so
  browsers load the new files together.
- To run it on a computer, use `python3 -m http.server` in this folder and open
  http://localhost:8000. Opening `index.html` directly will not work.
- Never put API keys or passwords in this repo. It is public, and so is the page.
- Past runs are saved only in the browser you used.
- Weather comes from [Open-Meteo](https://open-meteo.com/). Its free service is for
  non-commercial use, with a daily limit. Each city counts as a request, so one run
  uses 54. For commercial use, get one of their paid plans.
