// SPDX-License-Identifier: AGPL-3.0-only
import type { Call } from "./api";
import type { OpenWeatherConfig } from "./config";

const text = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const needText = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = text(value);
  if (!trimmed) throw new Error(`OpenWeather ${operation} needs "${name}"`);
  return trimmed;
};

const needNumber = (value: number | undefined, name: string, operation: string): number => {
  if (value === undefined || Number.isNaN(value)) {
    throw new Error(`OpenWeather ${operation} needs "${name}"`);
  }
  return value;
};

/** The OpenWeather call for one operation, without the network. */
export function buildRequest(c: OpenWeatherConfig): Call {
  const op = `${c.resource}.${c.operation}`;

  switch (op) {
    case "currentWeather.get":
    case "forecast.get": {
      const path = c.resource === "currentWeather" ? "/data/2.5/weather" : "/data/2.5/forecast";
      const query: Record<string, unknown> = {
        units: c.units,
        lang: text(c.lang),
      };

      if (c.locationMode === "city") {
        query.q = needText(c.q, "q", op);
      } else if (c.locationMode === "coordinates") {
        query.lat = needNumber(c.lat, "lat", op);
        query.lon = needNumber(c.lon, "lon", op);
      } else {
        query.zip = needText(c.zip, "zip", op);
      }

      return { method: "GET", path, query };
    }

    case "geocoding.direct":
      return {
        method: "GET",
        path: "/geo/1.0/direct",
        query: {
          q: needText(c.q, "q", op),
          limit: c.limit,
        },
      };

    case "geocoding.reverse":
      return {
        method: "GET",
        path: "/geo/1.0/reverse",
        query: {
          lat: needNumber(c.lat, "lat", op),
          lon: needNumber(c.lon, "lon", op),
        },
      };
  }

  throw new Error(`Unknown OpenWeather operation "${op}"`);
}
