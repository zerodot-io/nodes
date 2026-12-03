// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callOpenWeather, OPENWEATHER_CREDENTIAL, openWeatherAccess } from "./api";
import { openWeatherConfig } from "./config";
import { OPENWEATHER_ICON } from "./icon";
import { buildRequest } from "./request";

export default defineNode({
  type: "openweather.api",
  label: "OpenWeather",
  description: "Get current weather, forecasts, and geocoding from OpenWeather",
  category: "integration",
  app: "OpenWeather",
  actions: [
    { label: "Get current weather", config: { resource: "currentWeather", operation: "get" } },
    { label: "Get 5-day forecast", config: { resource: "forecast", operation: "get" } },
    { label: "Geocode a location", config: { resource: "geocoding", operation: "direct" } },
    {
      label: "Reverse geocode coordinates",
      config: { resource: "geocoding", operation: "reverse" },
    },
  ],
  icon: "Sun01Icon",
  iconUrl: OPENWEATHER_ICON,
  config: openWeatherConfig,
  defaultConfig: {
    resource: "currentWeather",
    operation: "get",
    locationMode: "city",
    units: "metric",
    limit: 5,
    timeoutMs: 30_000,
  },
  credentialTypes: [OPENWEATHER_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.operation === "string"
      ? `${String(config.resource ?? "currentWeather")}: ${config.operation}`
      : undefined,
  async run({ config, credential, signal }) {
    const access = openWeatherAccess(credential);
    const options = { signal, timeoutMs: config.timeoutMs };
    const request = buildRequest(config);
    const data = await callOpenWeather(access, request, options);
    return { port: "out", data };
  },
});
