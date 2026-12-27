// The whole workflow is described here.
//
// To add a city, add a line to a region: ["Name", latitude, longitude].
// To add a region, copy a whole block. It joins the workflow, the globe and the
// summary by itself. Cities near the top of a region get their label first
// when the globe is crowded.

const regions = [
  { id: "isles", name: "UK, Ireland and Jersey", cities: [
    // Jersey in the Channel Islands. For New Jersey (Newark) use 40.74, -74.17.
    ["Dublin", 53.35, -6.26], ["Jersey", 49.19, -2.11], ["London", 51.51, -0.13],
    ["Edinburgh", 55.95, -3.19], ["Belfast", 54.60, -5.93], ["Cardiff", 51.48, -3.18],
  ] },
  { id: "nordics", name: "Nordics and Baltics", cities: [
    ["Stockholm", 59.33, 18.07], ["Oslo", 59.91, 10.75], ["Reykjavik", 64.15, -21.94],
    ["Helsinki", 60.17, 24.94], ["Copenhagen", 55.68, 12.57], ["Riga", 56.95, 24.11],
    ["Vilnius", 54.69, 25.28], ["Tallinn", 59.44, 24.75],
  ] },
  { id: "west", name: "Western Europe", cities: [
    ["Paris", 48.86, 2.35], ["Amsterdam", 52.37, 4.90], ["Brussels", 50.85, 4.35],
    ["Monaco", 43.73, 7.42], ["Luxembourg", 49.61, 6.13],
  ] },
  { id: "central", name: "Central Europe", cities: [
    ["Berlin", 52.52, 13.41], ["Vienna", 48.21, 16.37], ["Warsaw", 52.23, 21.01],
    ["Budapest", 47.50, 19.04], ["Bern", 46.95, 7.45], ["Prague", 50.08, 14.44],
    ["Bratislava", 48.15, 17.11], ["Vaduz", 47.14, 9.52],
  ] },
  { id: "south", name: "Southern Europe", cities: [
    ["Rome", 41.90, 12.50], ["Madrid", 40.42, -3.70], ["Athens", 37.98, 23.73],
    ["Lisbon", 38.72, -9.14], ["Valletta", 35.90, 14.51], ["Nicosia", 35.17, 33.36],
    ["Andorra la Vella", 42.51, 1.52], ["San Marino", 43.94, 12.45],
  ] },
  { id: "balkans", name: "Balkans and Romania", cities: [
    ["Bucharest", 44.43, 26.10], ["Belgrade", 44.79, 20.45], ["Sofia", 42.70, 23.32],
    ["Zagreb", 45.81, 15.98], ["Tirana", 41.33, 19.82], ["Sarajevo", 43.86, 18.41],
    ["Skopje", 42.00, 21.43], ["Ljubljana", 46.06, 14.51], ["Podgorica", 42.44, 19.26],
    ["Pristina", 42.66, 21.17],
  ] },
  { id: "east", name: "Eastern Europe and Caucasus", cities: [
    ["Kyiv", 50.45, 30.52], ["Moscow", 55.76, 37.62], ["Ankara", 39.93, 32.86],
    ["Minsk", 53.90, 27.57], ["Tbilisi", 41.72, 44.79], ["Baku", 40.41, 49.87],
    ["Chisinau", 47.01, 28.86], ["Yerevan", 40.18, 44.51],
  ] },
  { id: "australia", name: "Australia", cities: [
    ["Sydney", -33.87, 151.21],
  ] },
];

export const workflow = [
  { id: "coordinator", name: "Coordinator", type: "coordinator", needs: [] },
  ...regions.map((r) => ({
    id: r.id, name: r.name, type: "weather", needs: ["coordinator"],
    cities: r.cities.map(([name, lat, lon], rank) => ({ name, lat, lon, rank })),
  })),
  { id: "summary", name: "Summary", type: "summary", needs: regions.map((r) => r.id) },
];

// Buttons above the globe: where to look and how far to zoom in.
export const views = [
  { name: "World", lat: 35, lon: 15, zoom: 1 },
  { name: "Europe", lat: 50, lon: 14, zoom: 2.5 },
  { name: "Sydney", lat: -28, lon: 145, zoom: 1.6 },
];
