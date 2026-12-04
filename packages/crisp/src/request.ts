// SPDX-License-Identifier: AGPL-3.0-only
import type { CrispAccess, CrispRequest } from "./api";
import type { CrispConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Crisp ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The website ID from config, or from the credential when config leaves it empty. */
export function resolveWebsiteId(access: CrispAccess, config: CrispConfig): string {
  const value = optionalString(config.websiteId) ?? access.websiteId;
  if (!value) {
    throw new Error(
      `Crisp ${config.resource}.${config.operation} needs "websiteId" in the config or credential`,
    );
  }
  return value;
}

/** The Crisp API request for one operation, without the network. */
export function buildRequest(access: CrispAccess, config: CrispConfig): CrispRequest {
  const op = `${config.resource}.${config.operation}`;
  const websiteId = encodeURIComponent(resolveWebsiteId(access, config));

  switch (op) {
    case "conversation.list":
      return {
        method: "GET",
        path: `/website/${websiteId}/conversations/${config.pageNumber}`,
      };
    case "conversation.create":
      return {
        method: "POST",
        path: `/website/${websiteId}/conversation`,
      };
    case "conversation.get":
      return {
        method: "GET",
        path: `/website/${websiteId}/conversation/${id(config.sessionId, "sessionId", op)}`,
      };
    case "conversation.changeState":
      return {
        method: "PATCH",
        path: `/website/${websiteId}/conversation/${id(config.sessionId, "sessionId", op)}/state`,
        body: { state: need(config.state, "state", op) },
      };
    case "message.send": {
      const body: Record<string, unknown> = {
        type: config.messageType,
        from: config.from,
        origin: config.origin,
        content: need(config.content, "content", op),
      };
      return {
        method: "POST",
        path: `/website/${websiteId}/conversation/${id(config.sessionId, "sessionId", op)}/message`,
        body,
      };
    }
    case "message.getMessages":
      return {
        method: "GET",
        path: `/website/${websiteId}/conversation/${id(config.sessionId, "sessionId", op)}/messages`,
      };
    case "people.getProfile":
      return {
        method: "GET",
        path: `/website/${websiteId}/people/profile/${id(config.peopleId, "peopleId", op)}`,
      };
    case "people.createProfile":
      // Crisp requires both the email and the nickname to create a profile.
      return {
        method: "POST",
        path: `/website/${websiteId}/people/profile`,
        body: {
          email: need(config.email, "email", op),
          person: { nickname: need(config.nickname, "nickname", op) },
        },
      };
    case "people.updateProfile": {
      const body: Record<string, unknown> = {};
      const email = optionalString(config.email);
      if (email) body.email = email;
      const nickname = optionalString(config.nickname);
      if (nickname) body.person = { nickname };
      // An empty body changes nothing, so ask for at least one field.
      if (Object.keys(body).length === 0) {
        throw new Error(`Crisp ${op} needs "email" or "nickname"`);
      }
      return {
        method: "PATCH",
        path: `/website/${websiteId}/people/profile/${id(config.peopleId, "peopleId", op)}`,
        body,
      };
    }
    case "people.listProfiles":
      return {
        method: "GET",
        path: `/website/${websiteId}/people/profiles/${config.pageNumber}`,
      };
  }

  throw new Error(`Unknown Crisp operation "${op}"`);
}
