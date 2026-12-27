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

  weather: {
    async run({ agent, step, setRaw }) {
      const url = await step("Build the request", (say) => {
        say(`Position ${agent.latitude}, ${agent.longitude}`);
        return "https://api.open-meteo.com/v1/forecast?" +
          `latitude=${agent.latitude}&longitude=${agent.longitude}&current=${FIELDS.join(",")}&timezone=auto`;
      });
      const data = await step("Fetch current weather", async (say) => {
        const body = await fetchJson(url);
        setRaw(body);
        say("Open-Meteo answered");
        return body;
      });
      await step("Check the data", (say) => {
        const c = data.current ?? {};
        const missing = FIELDS.filter((f) => !Number.isFinite(c[f]));
        if (missing.length) throw new Error(`Missing from the answer: ${missing.join(", ")}.`);
        if (c.temperature_2m < -90 || c.temperature_2m > 60) throw new Error(`${c.temperature_2m}°C is not a believable temperature.`);
        // `time` is local to the city, so take its UTC offset off before comparing.
        const age = Date.now() - (Date.parse(`${c.time}Z`) - data.utc_offset_seconds * 1000);
        if (!(Math.abs(age) < 2 * 3600e3)) throw new Error("The reading is more than two hours old.");
        say(`All ${FIELDS.length} values present and recent`);
      });
      const c = data.current;
      return {
        headline: `${Math.round(c.temperature_2m)}°C`,
        note: CONDITIONS[c.weather_code] ?? "Unknown sky",
        localTime: c.time.slice(11, 16),
        city: agent.name, temp: c.temperature_2m, feels: c.apparent_temperature,
        humidity: c.relative_humidity_2m, rain: c.precipitation, wind: c.wind_speed_10m,
      };
    },
  },

  summary: {
    allowPartial: true, // still useful when one city fails
    async run({ inputs, step }) {
      const cities = await step("Collect the results", (say) => {
        const ok = inputs.filter((n) => n.status === "done").map((n) => n.output);
        say(`${ok.length} of ${inputs.length} cities reported`);
        return ok;
      });
      const missing = inputs.filter((n) => n.status !== "done").map((n) => n.name);
      return step("Compare the cities", (say) => {
        const top = (key) => cities.reduce((a, b) => (b[key] > a[key] ? b : a));
        const low = (key) => cities.reduce((a, b) => (b[key] < a[key] ? b : a));
        const warm = top("temp"), cold = low("temp"), windy = top("wind");
        const wet = cities.filter((c) => c.rain > 0).map((c) => c.city);
        const gap = Math.round(warm.temp - cold.temp);
        const parts = [];
        if (cities.length > 1) {
          parts.push(`${warm.city} is warmest at ${Math.round(warm.temp)}°C and ${cold.city} is coldest at ${Math.round(cold.temp)}°C.`);
          parts.push(`${windy.city} has the most wind, ${Math.round(windy.wind)} km/h.`);
        } else parts.push(`Only ${warm.city} reported: ${Math.round(warm.temp)}°C, wind ${Math.round(warm.wind)} km/h.`);
        parts.push(wet.length ? `Rain or snow is falling in ${names(wet)}.` : "No rain or snow right now.");
        if (missing.length) parts.push(`No data for ${names(missing)}.`);
        say(cities.length > 1 ? `${gap}°C between warmest and coldest` : "Nothing to compare with");
        return {
          headline: cities.length > 1 ? `${warm.city} is ${gap}°C warmer than ${cold.city}` : `Only ${warm.city} reported`,
          note: parts.join(" "),
        };
      });
    },
  },
};
