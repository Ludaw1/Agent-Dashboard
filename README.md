# Agent-Dashboard

A small web page that runs a group of agents and shows what each one is doing.

```
Coordinator -> Sydney / Dublin / Jersey -> Summary
```

The agents are fixed scripts, not AI. They run in your browser while the page is open.
Tap any box to see its steps, timings, errors and the raw data it received.

## Put it online

1. On GitHub, open **Settings > Pages**.
2. Under **Build and deployment**, set the source to **Deploy from a branch**.
3. Choose the branch and **/ (root)**, then **Save**.

The page appears at https://ludaw1.github.io/Agent-Dashboard/ after a minute or two.

## Add an agent

Edit `agents.config.js`. For another city, copy a weather agent, change its `id`,
`name` and position, then add its `id` to the summary agent's `needs`.
For a new kind of work, add a type to `agent-types.js`.

## Files

| File | What it does |
|---|---|
| `agents.config.js` | Which agents exist and what order they run in |
| `agent-types.js` | What each kind of agent does |
| `engine.js` | Runs agents, records steps, handles failures and retries |
| `app.js`, `index.html`, `styles.css` | The page |

## Good to know

- To run it on a computer, use `python3 -m http.server` in this folder and open
  http://localhost:8000. Opening `index.html` directly will not work.
- Never put API keys or passwords in this repo. It is public, and so is the page.
- Past runs are saved only in the browser you used.
- Weather comes from [Open-Meteo](https://open-meteo.com/). Its free service is for
  non-commercial use, so a commercial version needs one of their paid plans.
