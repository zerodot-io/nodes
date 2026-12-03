// SPDX-License-Identifier: AGPL-3.0-only
import type { StravaRequest } from "./api";
import type { StravaConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Strava ${operation} needs "${name}"`);
  return trimmed;
};

const needNumber = (value: number | undefined, name: string, operation: string): number => {
  if (value === undefined) throw new Error(`Strava ${operation} needs "${name}"`);
  return value;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

/** The Strava API request for one operation, without the network. */
export function buildRequest(config: StravaConfig): StravaRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "activity.get":
      return {
        method: "GET",
        path: `/activities/${id(config.activityId, "activityId", op)}`,
      };
    case "activity.getAll":
      return {
        method: "GET",
        path: "/athlete/activities",
        query: {
          page: config.page,
          per_page: config.perPage,
        },
      };
    case "activity.create": {
      const description = config.description?.trim();
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
        sport_type: need(config.sportType, "sportType", op),
        start_date_local: need(config.startDateLocal, "startDateLocal", op),
        elapsed_time: needNumber(config.elapsedTime, "elapsedTime", op),
      };
      if (description) body.description = description;
      if (config.distance !== undefined) body.distance = config.distance;
      return {
        method: "POST",
        path: "/activities",
        body,
      };
    }
    case "athlete.get":
      return {
        method: "GET",
        path: "/athlete",
      };
    case "club.get":
      return {
        method: "GET",
        path: `/clubs/${id(config.clubId, "clubId", op)}`,
      };
    case "club.getAll":
      return {
        method: "GET",
        path: "/athlete/clubs",
        query: {
          page: config.page,
          per_page: config.perPage,
        },
      };
  }

  throw new Error(`Unknown Strava operation "${op}"`);
}
