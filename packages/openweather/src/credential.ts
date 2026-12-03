// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import {
  callOpenWeather,
  DEFAULT_BASE_URL,
  OPENWEATHER_CREDENTIAL,
  openWeatherAccess,
} from "./api";
import { OPENWEATHER_ICON } from "./icon";

const TIMEOUT_MS = 10_000;

export const openWeatherCredential: CredentialTypeDefinition = {
  type: OPENWEATHER_CREDENTIAL,
  label: "OpenWeather API key",
  fields: z.object({
    /** From https://home.openweathermap.org/api_keys */
    apiKey: z.string().min(1).meta({ title: "API Key" }),
    /** Change it only for a proxy or a compatible endpoint. */
    baseUrl: z.string().default(DEFAULT_BASE_URL).meta({
      title: "Base URL",
      placeholder: DEFAULT_BASE_URL,
      description: "The address of the OpenWeather API. Use the default for OpenWeather",
    }),
  }),
  secretFields: ["apiKey"],
  icon: "Key01Icon",
  iconUrl: OPENWEATHER_ICON,
  async test(credential) {
    const access = openWeatherAccess(credential);
    // Geocoding is a cheap call to check that the key works.
    await callOpenWeather(
      access,
      { method: "GET", path: "/geo/1.0/direct", query: { q: "London", limit: 1 } },
      { signal: AbortSignal.timeout(TIMEOUT_MS), timeoutMs: TIMEOUT_MS },
    );
  },
};
