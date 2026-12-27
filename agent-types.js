// What each kind of agent does. Each type has a run() that returns
// { headline, note, ... }: the headline and note are shown in its box.

const FIELDS = ["temperature_2m", "apparent_temperature", "relative_humidity_2m",
  "precipitation", "weather_code", "wind_speed_10m", "is_day"];

const CONDITIONS = {
  0: "Clear", 1: "Mostly clear", 2: "Part cloudy", 3: "Overcast", 45: "Fog", 48: "Icy fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Icy drizzle", 57: "Icy drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Icy rain", 67: "Icy rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
  80: "Light showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers",
  95: "Thunderstorm", 96: "Storm, hail", 99: "Storm, hail",
};

async function fetchJson(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(12000), cache: "no-store" });
  } catch (err) {
    throw new Error(err.name === "TimeoutError"
      ? "The weather service took longer than 12 seconds to answer."
      : "Could not reach the weather service. Check your connection.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`The weather service returned an error (${res.status}${body?.reason ? `: ${body.reason}` : ""}).`);
  if (!body) throw new Error("The weather service sent something that is not valid JSON.");
  return body;
}

// Says what is wrong with one city's answer, or returns nothing if it is fine.
function findProblem(data) {
  const c = data?.current ?? {};
  const missing = FIELDS.filter((f) => !Number.isFinite(c[f]));
  if (missing.length) return `Missing ${missing.join(", ")}.`;
  if (c.temperature_2m < -90 || c.temperature_2m > 60) return `${c.temperature_2m}°C is not believable.`;
  // `time` is local to the city, so take its UTC offset off before comparing.
  const age = Date.now() - (Date.parse(`${c.time}Z`) - data.utc_offset_seconds * 1000);
  if (!(Math.abs(age) < 2 * 3600e3)) return "The reading is more than two hours old.";
}

const reading = (city, c) => ({
  ...city, temp: c.temperature_2m, feels: c.apparent_temperature, sky: CONDITIONS[c.weather_code] ?? "Unknown sky",
  humidity: c.relative_humidity_2m, rain: c.precipitation, wind: c.wind_speed_10m, localTime: c.time.slice(11, 16),
});

const names = (list) => new Intl.ListFormat("en", { type: "conjunction" }).format(list);

export const agentTypes = {
  coordinator: {
    async run({ agent, workflow, step }) {
      const next = workflow.filter((a) => (a.needs ?? []).includes(agent.id));
      await step("Read the agent list", (say) => say(`${workflow.length} agents in this workflow`));
      await step("Hand out the work", (say) => say(`Starting ${names(next.map((a) => a.name))} together`));
      return { headline: "Work handed out", note: `${next.length} agents started` };
    },
  },

  // One request covers every city in the region.
  weather: {
    async run({ agent, step, setRaw }) {
      const url = await step("Build the request", (say) => {
        say(`${agent.cities.length} ${agent.cities.length === 1 ? "city" : "cities"} in one request`);
        const all = (key) => agent.cities.map((c) => c[key]).join(",");
        return "https://api.open-meteo.com/v1/forecast?" +
          `latitude=${all("lat")}&longitude=${all("lon")}&current=${FIELDS.join(",")}&timezone=auto`;
      });
      const answers = await step("Fetch current weather", async (say) => {
        const body = await fetchJson(url);
        setRaw(body);
        const list = Array.isArray(body) ? body : [body]; // a single city comes back on its own
        if (list.length !== agent.cities.length)
          throw new Error(`Asked for ${agent.cities.length} cities but got ${list.length}.`);
        say(`Open-Meteo answered for ${list.length}`);
        return list;
      });
      const { good, bad } = await step("Check the data", (say) => {
        const good = [], bad = [];
        agent.cities.forEach((city, i) => {
          const problem = findProblem(answers[i]);
          if (problem) bad.push({ ...city, problem });
          else good.push(reading(city, answers[i].current));
        });
        if (!good.length) throw new Error(`No usable readings. ${bad[0].name}: ${bad[0].problem}`);
        say(bad.length ? `${good.length} good, ${bad.length} left out` : `All ${good.length} complete and recent`);
        return { good, bad };
      });
      const temps = good.map((c) => Math.round(c.temp));
      const low = Math.min(...temps), high = Math.max(...temps);
      return {
        headline: low === high ? `${low}°C` : `${low} to ${high}°C`,
        note: good.length === 1 ? `${good[0].name}, ${good[0].sky.toLowerCase()}`
          : `${good.length} cities${bad.length ? `, ${bad.length} left out` : ""}`,
        cities: good, leftOut: bad,
      };
    },
  },

  summary: {
    allowPartial: true, // still useful when one region fails
    async run({ inputs, step }) {
      const cities = await step("Collect the results", (say) => {
        const ok = inputs.filter((n) => n.status === "done");
        const all = ok.flatMap((n) => n.output.cities);
        say(`${all.length} cities from ${ok.length} of ${inputs.length} regions`);
        return all;
      });
      const missing = inputs.filter((n) => n.status !== "done").map((n) => n.name);
      return step("Compare the cities", (say) => {
        const best = (key, sign) => cities.reduce((a, b) => (sign * b[key] > sign * a[key] ? b : a));
        const warm = best("temp", 1), cold = best("temp", -1), windy = best("wind", 1);
        const wet = cities.filter((c) => c.rain > 0).length;
        const gap = Math.round(warm.temp - cold.temp);
        say(`${gap}°C between warmest and coldest`);
        return {
          headline: `${warm.name} is warmest at ${Math.round(warm.temp)}°C`,
          note: `${cold.name} is coldest at ${Math.round(cold.temp)}°C. ` +
            `${windy.name} has the most wind, ${Math.round(windy.wind)} km/h. ` +
            (wet ? `Rain or snow in ${wet} of ${cities.length} cities.` : "No rain or snow anywhere.") +
            (missing.length ? ` No data for ${names(missing)}.` : ""),
        };
      });
    },
  },
};
