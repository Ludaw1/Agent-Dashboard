// The whole workflow is described here. To add a city, copy a weather agent,
// change its details, and add its id to the summary agent's `needs` list.
//
//   id     unique name, letters, numbers and dashes
//   name   what the box on screen says
//   type   which kind of work it does (see agent-types.js)
//   needs  ids of the agents that must finish before this one starts

export const workflow = [
  { id: "coordinator", name: "Coordinator", type: "coordinator", needs: [] },

  { id: "sydney", name: "Sydney", type: "weather", needs: ["coordinator"],
    latitude: -33.87, longitude: 151.21 },
  { id: "dublin", name: "Dublin", type: "weather", needs: ["coordinator"],
    latitude: 53.35, longitude: -6.26 },
  // Jersey in the Channel Islands. For New Jersey (Newark) use 40.74, -74.17.
  { id: "jersey", name: "Jersey", type: "weather", needs: ["coordinator"],
    latitude: 49.19, longitude: -2.11 },

  { id: "summary", name: "Summary", type: "summary",
    needs: ["sydney", "dublin", "jersey"] },
];
