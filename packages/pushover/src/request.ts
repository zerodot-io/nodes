// SPDX-License-Identifier: AGPL-3.0-only
import type { PushoverAccess, PushoverCall } from "./api";
import type { PushoverConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Pushover ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Pushover API request for one operation, without the network. */
export function buildRequest(config: PushoverConfig, access: PushoverAccess): PushoverCall {
  const op = `${config.resource}.${config.operation}`;
  const user = optionalString(config.userKey) ?? access.userKey;

  switch (op) {
    case "message.send": {
      const message = need(config.message, "message", op);
      if (config.html && config.monospace) {
        throw new Error("Pushover message.send cannot enable both HTML and monospace");
      }
      if (config.priority === 2) {
        if (config.retry === undefined) {
          throw new Error('Pushover message.send needs "retry" for emergency priority');
        }
        if (config.expire === undefined) {
          throw new Error('Pushover message.send needs "expire" for emergency priority');
        }
      }

      const body: Record<string, string | number | boolean | undefined> = {
        token: access.apiToken,
        user,
        message,
      };

      const title = optionalString(config.title);
      const device = optionalString(config.device);
      const sound = optionalString(config.sound);
      const url = optionalString(config.url);
      const urlTitle = optionalString(config.urlTitle);
      const callback = optionalString(config.callback);
      const tags = optionalString(config.tags);

      if (title !== undefined) body.title = title;
      if (device !== undefined) body.device = device;
      if (config.priority !== 0) body.priority = config.priority;
      if (sound !== undefined) body.sound = sound;
      if (config.html) body.html = 1;
      if (config.monospace) body.monospace = 1;
      if (url !== undefined) body.url = url;
      if (urlTitle !== undefined) body.url_title = urlTitle;
      if (config.timestamp !== undefined) body.timestamp = config.timestamp;
      if (config.ttl !== undefined) body.ttl = config.ttl;
      if (config.retry !== undefined) body.retry = config.retry;
      if (config.expire !== undefined) body.expire = config.expire;
      if (callback !== undefined) body.callback = callback;
      if (tags !== undefined) body.tags = tags;

      return { method: "POST", path: "/messages.json", body };
    }

    case "user.validate": {
      const body: Record<string, string | number | boolean | undefined> = {
        token: access.apiToken,
        user,
      };
      const device = optionalString(config.device);
      if (device !== undefined) body.device = device;
      return { method: "POST", path: "/users/validate.json", body };
    }

    case "receipt.get": {
      const receipt = need(config.receipt, "receipt", op);
      return {
        method: "GET",
        path: `/receipts/${encodeURIComponent(receipt)}.json`,
        query: { token: access.apiToken },
      };
    }

    case "receipt.cancel": {
      const receipt = need(config.receipt, "receipt", op);
      return {
        method: "POST",
        path: `/receipts/${encodeURIComponent(receipt)}/cancel.json`,
        body: { token: access.apiToken },
      };
    }
  }

  throw new Error(`Unknown Pushover operation "${op}"`);
}
