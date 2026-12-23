/** Line icons (24px grid) for things on the plan. The keys are stored with a shop's own assets: don't rename. */
export const FIXTURE_ICONS = {
  chef: "M6 14v6h12v-6M6 14a4 4 0 0 1-.9-7.9A5 5 0 0 1 12 3a5 5 0 0 1 6.9 3.1A4 4 0 0 1 18 14zM6 17h12",
  glass: "M5 3h14l-7 9zM12 12v9M8 21h8",
  coffee: "M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3",
  restroom: "M7 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M4.5 8h5v6H8.5v7h-3v-7h-1zM17 8l-3 8h1.5v5h3v-5H20zM12 3v18",
  register: "M4 13h16v7H4zM6 13l1.5-6h9L18 13M9 4h6v3H9zM8 16.5h.01M12 16.5h.01M16 16.5h.01",
  cloche: "M3 17a9 9 0 0 1 18 0zM2 20h20M12 8V6M10.5 5h3",
  snowflake: "M12 2v20M4 6.5l16 11M20 6.5l-16 11M9 4l3 2.5L15 4M9 20l3-2.5 3 2.5",
  drop: "M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3",
  screen: "M3 5h18v11H3zM8 20h8M12 16v4",
  leaf: "M5 19C4 10 10 4 20 4c0 10-5 16-13 15M5 21c1-5 4-9 9-11",
  flame: "M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0C7 11 8.5 10 9 8c1.5.5 2.5 1.5 2.5 3C13 9 12.5 6 12 3",
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  cake: "M4 20h16v-7H4zM4 16c2 1.5 3.5 1.5 5.300 0 1.8 1.5 3.600 1.5 5.400 0 1.8 1.5 3.300 1.5 5.300 0M12 13V9M12 6.5V4",
  box: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9",
  star: "m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.5l6.300-.8z",
  chair: "M7 3v11h10V3M5 14h14M7 14v7M17 14v7M7 8h10",
  baby: "M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M7 11h10M9 11v5h6v-5M9 16l-2 5M15 16l2 5",
  lamp: "M8 3h8l3 8H5zM12 11v9M8 21h8",
  fish: "M3 12c4-6 11-6 15 0-4 6-11 6-15 0M18 12l4-4v8zM8 11h.01",
  umbrella: "M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0M12 3V2",
  door: "M6 21V3h12v18M3 21h18M14.5 12h.01",
} as const;

export type FixtureIcon = keyof typeof FIXTURE_ICONS;
export const fixtureIcon = (key: string | null | undefined): string | null =>
  key && key in FIXTURE_ICONS ? FIXTURE_ICONS[key as FixtureIcon] : null;
