// SPDX-License-Identifier: AGPL-3.0-only
import { z } from "zod";

export const RESOURCES = ["currentWeather", "forecast", "geocoding"] as const;
export type Resource = (typeof RESOURCES)[number];

export const OPERATIONS_OF = {
  currentWeather: ["get"],
  forecast: ["get"],
  geocoding: ["direct", "reverse"],
} as const satisfies Record<Resource, readonly string[]>;

const ALL_OPERATIONS = [...new Set(Object.values(OPERATIONS_OF).flat())] as [string, ...string[]];

export const LOCATION_MODES = ["city", "coordinates", "zip"] as const;
export const UNITS = ["standard", "metric", "imperial"] as const;

type Operations = { [R in Resource]?: readonly (typeof OPERATIONS_OF)[R][number][] };

/** Show a field for these operations of these resources. */
const on = (operations: Operations) => ({
  showWhen: Object.entries(operations).map(([resource, ops]) => ({
    resource: [resource],
    operation: [...(ops ?? [])],
  })),
});

export const openWeatherConfig = z
  .object({
    resource: z
      .enum(RESOURCES)
      .default("currentWeather")
      .meta({
        labels: {
          currentWeather: "Current Weather",
          forecast: "Forecast",
          geocoding: "Geocoding",
        },
        hints: {
          currentWeather: "Get the current weather for a location",
          forecast: "Get the 5-day / 3-hour forecast for a location",
          geocoding: "Look up coordinates or place names",
        },
      }),
    operation: z
      .enum(ALL_OPERATIONS)
      .default("get")
      .meta({
        labels: {
          get: "Get",
          direct: "Direct Geocode",
          reverse: "Reverse Geocode",
        },
        hints: {
          get: "Get weather data",
          direct: "Find coordinates for a city or place name",
          reverse: "Find place names for coordinates",
        },
      }),

    locationMode: z
      .enum(LOCATION_MODES)
      .default("city")
      .meta({
        ...on({ currentWeather: ["get"], forecast: ["get"] }),
        title: "Location By",
        labels: {
          city: "City Name",
          coordinates: "Coordinates",
          zip: "ZIP Code",
        },
      }),

    q: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["currentWeather", "forecast"], operation: ["get"], locationMode: ["city"] },
          { resource: ["geocoding"], operation: ["direct"] },
        ],
        title: "Location",
        description:
          'City name, state code, and country code, such as "London", "London,GB", or "London,OH,US"',
        requiredWhenShown: true,
      }),

    lat: z
      .number()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["currentWeather", "forecast"],
            operation: ["get"],
            locationMode: ["coordinates"],
          },
          { resource: ["geocoding"], operation: ["reverse"] },
        ],
        title: "Latitude",
        description: "Latitude, such as 51.5074",
        requiredWhenShown: true,
      }),

    lon: z
      .number()
      .optional()
      .meta({
        showWhen: [
          {
            resource: ["currentWeather", "forecast"],
            operation: ["get"],
            locationMode: ["coordinates"],
          },
          { resource: ["geocoding"], operation: ["reverse"] },
        ],
        title: "Longitude",
        description: "Longitude, such as -0.1278",
        requiredWhenShown: true,
      }),

    zip: z
      .string()
      .optional()
      .meta({
        showWhen: [
          { resource: ["currentWeather", "forecast"], operation: ["get"], locationMode: ["zip"] },
        ],
        title: "ZIP Code",
        description: 'ZIP or postal code, such as "94040,US"',
        requiredWhenShown: true,
      }),

    units: z
      .enum(UNITS)
      .default("metric")
      .meta({
        ...on({ currentWeather: ["get"], forecast: ["get"] }),
        labels: {
          standard: "Standard (Kelvin)",
          metric: "Metric (Celsius)",
          imperial: "Imperial (Fahrenheit)",
        },
      }),

    lang: z
      .string()
      .optional()
      .meta({
        ...on({ currentWeather: ["get"], forecast: ["get"] }),
        title: "Language",
        description: 'Language code for descriptions, such as "en", "fr", or "de"',
      }),

    limit: z
      .number()
      .int()
      .min(1)
      .max(5)
      .default(5)
      .meta({
        ...on({ geocoding: ["direct"] }),
        description: "Maximum number of locations to return (1-5)",
      }),

    timeoutMs: z.number().int().min(1).max(300_000).default(30_000),
  })
  .superRefine((config, context) => {
    const operations: readonly string[] = OPERATIONS_OF[config.resource];
    if (!operations.includes(config.operation)) {
      context.addIssue({
        code: "custom",
        path: ["operation"],
        message: `"${config.operation}" is not an operation of "${config.resource}"`,
      });
    }
  });

export type OpenWeatherConfig = z.output<typeof openWeatherConfig>;
