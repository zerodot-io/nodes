// SPDX-License-Identifier: AGPL-3.0-only
import type { HootsuiteRequest } from "./api";
import type { HootsuiteConfig } from "./config";

export const list = (text: string | undefined): string[] | undefined => {
  const items = text
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items && items.length > 0 ? items : undefined;
};

const need = <T>(value: T | undefined, name: string, operation: string): T => {
  if (value === undefined || value === "") throw new Error(`"${name}" is needed to ${operation}`);
  return value;
};

const compact = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));

function parseJson(text: string | undefined, name: string, kind: "object" | "array") {
  if (!text?.trim()) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`"${name}" must be JSON`);
  }
  const ok =
    kind === "array"
      ? Array.isArray(value)
      : typeof value === "object" && value !== null && !Array.isArray(value);
  if (!ok) throw new Error(`"${name}" must be a JSON ${kind}`);
  return value;
}

const enc = encodeURIComponent;

const SCIM_USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
const SCIM_GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
const SCIM_PATCH_SCHEMA = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

/** The body of a message. `mediaIds` come from the config and from an upload of the node. */
export function messageBody(c: HootsuiteConfig, uploadedMediaIds: string[] = []) {
  const op = "schedule a message";
  const profiles = need(list(c.socialProfileIds), "socialProfileIds", op);
  const mediaIds = [...(list(c.mediaIds) ?? []), ...uploadedMediaIds];
  const videoOptions =
    c.facebookVideoTitle !== undefined || c.facebookVideoCategory !== undefined
      ? {
          facebook: compact({ title: c.facebookVideoTitle, category: c.facebookVideoCategory }),
        }
      : undefined;
  const hasLocation = c.latitude !== undefined || c.longitude !== undefined;
  if (hasLocation && (c.latitude === undefined || c.longitude === undefined)) {
    throw new Error('"latitude" and "longitude" are both needed');
  }
  const urls = list(c.mediaUrls);
  return compact({
    text: c.text,
    socialProfileIds: profiles,
    scheduledSendTime: c.scheduledSendTime || undefined,
    webhookUrls: list(c.webhookUrls),
    tags: list(c.tags),
    targeting: parseJson(c.targeting, "targeting", "object"),
    privacy: parseJson(c.privacy, "privacy", "object"),
    location: hasLocation ? { latitude: c.latitude, longitude: c.longitude } : undefined,
    emailNotification: c.emailNotification,
    mediaUrls: urls?.map((url) => ({ url })),
    media: mediaIds.length > 0 ? mediaIds.map((id) => compact({ id, videoOptions })) : undefined,
    extendedInfo: parseJson(c.extendedInfo, "extendedInfo", "array"),
  });
}

function review(c: HootsuiteConfig, op: string, reject: boolean) {
  return compact({
    reason: reject ? need(c.reason, "reason", op) : undefined,
    sequenceNumber: need(c.sequenceNumber, "sequenceNumber", op),
    reviewerType: c.reviewerType,
  });
}

function scimUser(c: HootsuiteConfig, op: string) {
  const name = compact({ givenName: c.givenName, familyName: c.familyName });
  const groups = list(c.groupIds)?.map((value) => ({ value }));
  return compact({
    schemas: [SCIM_USER_SCHEMA],
    userName: need(c.userName, "userName", op),
    name: Object.keys(name).length > 0 ? name : undefined,
    emails: c.scimEmail ? [{ primary: true, value: c.scimEmail, type: "work" }] : undefined,
    displayName: need(c.displayName, "displayName", op),
    timezone: c.timezone,
    preferredLanguage: c.language,
    title: c.scimTitle,
    groups,
    active: c.active,
  });
}

function scimGroup(c: HootsuiteConfig, op: string) {
  return compact({
    schemas: [SCIM_GROUP_SCHEMA],
    displayName: need(c.displayName, "displayName", op),
    members: list(c.memberIds)?.map((value) => ({ value })),
  });
}

function scimPatch(c: HootsuiteConfig, op: string) {
  return {
    schemas: [SCIM_PATCH_SCHEMA],
    Operations: need(
      parseJson(c.patchOperations, "patchOperations", "array"),
      "patchOperations",
      op,
    ),
  };
}

/** The API call for one operation, without the network. */
export function buildRequest(c: HootsuiteConfig): HootsuiteRequest {
  const op = `${c.resource}.${c.operation}`;
  const org = () => enc(need(c.organizationId, "organizationId", op));
  const team = () => enc(need(c.teamId, "teamId", op));
  const member = () => enc(need(c.memberId, "memberId", op));
  const profile = () => enc(need(c.socialProfileId, "socialProfileId", op));
  const message = () => enc(need(c.messageId, "messageId", op));
  const comment = () => enc(need(c.commentId, "commentId", op));
  const group = () => enc(need(c.groupId, "groupId", op));
  const orgMember = () => `/v1/organizations/${org()}/members/${member()}`;
  const orgTeam = () => `/v1/organizations/${org()}/teams/${team()}`;

  switch (op) {
    case "me.get":
      return { method: "GET", path: "/v1/me" };
    case "me.getOrganizations":
      return { method: "GET", path: "/v1/me/organizations" };
    case "me.getSocialProfiles":
      return { method: "GET", path: "/v1/me/socialProfiles" };
    case "me.getAdAccounts":
      return {
        method: "GET",
        path: "/v1/me/adAccounts",
        query: { organization_id: need(c.organizationId, "organizationId", op) },
      };

    case "message.schedule":
      return { method: "POST", path: "/v1/messages", body: messageBody(c) };
    case "message.get":
      return { method: "GET", path: `/v1/messages/${message()}` };
    case "message.getAll":
      return {
        method: "GET",
        path: "/v1/messages",
        list: "cursor",
        query: {
          startTime: need(c.startTime, "startTime", op),
          endTime: need(c.endTime, "endTime", op),
          state: c.state || undefined,
          socialProfileIds: list(c.socialProfileIds)?.join(","),
          includeUnscheduledReviewMsgs: c.includeUnscheduledReviewMsgs,
        },
      };
    case "message.delete":
      return { method: "DELETE", path: `/v1/messages/${message()}` };
    case "message.approve":
      return {
        method: "POST",
        path: `/v1/messages/${message()}/approve`,
        body: review(c, op, false),
      };
    case "message.reject":
      return {
        method: "POST",
        path: `/v1/messages/${message()}/reject`,
        body: review(c, op, true),
      };
    case "message.getHistory":
      return { method: "GET", path: `/v1/messages/${message()}/history` };

    case "comment.get":
      return { method: "GET", path: `/v1/comments/${comment()}` };
    case "comment.approve":
      return {
        method: "POST",
        path: `/v1/comments/${comment()}/approve`,
        body: review(c, op, false),
      };
    case "comment.reject":
      return {
        method: "POST",
        path: `/v1/comments/${comment()}/reject`,
        body: review(c, op, true),
      };

    case "media.createUploadUrl":
      return {
        method: "POST",
        path: "/v1/media",
        body: {
          sizeBytes: need(c.sizeBytes, "sizeBytes", op),
          mimeType: need(c.mimeType, "mimeType", op),
        },
      };
    case "media.get":
      return { method: "GET", path: `/v1/media/${enc(need(c.mediaId, "mediaId", op))}` };

    case "socialProfile.get":
      return { method: "GET", path: `/v1/socialProfiles/${profile()}` };
    case "socialProfile.getAll":
      return { method: "GET", path: "/v1/socialProfiles" };
    case "socialProfile.getTeams":
      return { method: "GET", path: `/v1/socialProfiles/${profile()}/teams` };

    case "member.get":
      return { method: "GET", path: `/v1/members/${member()}` };
    case "member.create": {
      const ids = need(list(c.organizationIds), "organizationIds", op).map((id) => {
        const number = Number(id);
        if (!Number.isInteger(number)) throw new Error('"organizationIds" must be numbers');
        return number;
      });
      return {
        method: "POST",
        path: "/v1/members",
        body: compact({
          organizationIds: ids,
          email: need(c.email, "email", op),
          fullName: need(c.fullName, "fullName", op),
          companyName: c.companyName,
          bio: c.bio,
          timezone: c.timezone,
          language: c.language,
        }),
      };
    }
    case "member.getOrganizations":
      return { method: "GET", path: `/v1/members/${member()}/organizations` };

    case "organization.getMembers":
      return { method: "GET", path: `/v1/organizations/${org()}/members` };
    case "organization.removeMember":
      return { method: "DELETE", path: orgMember() };
    case "organization.getMemberPermissions":
      return { method: "GET", path: `${orgMember()}/permissions` };
    case "organization.getMemberTeams":
      return { method: "GET", path: `${orgMember()}/teams` };
    case "organization.getMemberSocialProfiles":
      return { method: "GET", path: `${orgMember()}/socialProfiles` };
    case "organization.getMemberSocialProfilePermissions":
      return { method: "GET", path: `${orgMember()}/socialProfiles/${profile()}/permissions` };

    case "team.get":
      return { method: "GET", path: `/v1/teams/${team()}` };
    case "team.getAll":
      return { method: "GET", path: `/v1/organizations/${org()}/teams` };
    case "team.create":
      return {
        method: "POST",
        path: `/v1/organizations/${org()}/teams`,
        body: { teamName: need(c.teamName, "teamName", op) },
      };
    case "team.addMember":
      return { method: "POST", path: `${orgTeam()}/members/${member()}` };
    case "team.getMembers":
      return { method: "GET", path: `${orgTeam()}/members` };
    case "team.getMemberPermissions":
      return { method: "GET", path: `${orgTeam()}/members/${member()}/permissions` };
    case "team.getSocialProfiles":
      return { method: "GET", path: `${orgTeam()}/socialProfiles` };

    case "scimUser.create":
      return { method: "POST", path: "/scim/v2/Users", body: scimUser(c, op) };
    case "scimUser.get":
      return { method: "GET", path: `/scim/v2/Users/${member()}` };
    case "scimUser.getAll":
      return {
        method: "GET",
        path: "/scim/v2/Users",
        list: "scim",
        query: { filter: c.scimFilter },
      };
    case "scimUser.replace":
      return { method: "PUT", path: `/scim/v2/Users/${member()}`, body: scimUser(c, op) };
    case "scimUser.update":
      return { method: "PATCH", path: `/scim/v2/Users/${member()}`, body: scimPatch(c, op) };

    case "scimGroup.create":
      return { method: "POST", path: "/scim/v2/Groups", body: scimGroup(c, op) };
    case "scimGroup.get":
      return { method: "GET", path: `/scim/v2/Groups/${group()}` };
    case "scimGroup.getAll":
      return {
        method: "GET",
        path: "/scim/v2/Groups",
        list: "scim",
        query: { filter: c.scimFilter },
      };
    case "scimGroup.replace":
      return { method: "PUT", path: `/scim/v2/Groups/${group()}`, body: scimGroup(c, op) };
    case "scimGroup.update":
      return { method: "PATCH", path: `/scim/v2/Groups/${group()}`, body: scimPatch(c, op) };

    case "scimResourceType.getAll":
      return { method: "GET", path: "/scim/v2/ResourceTypes" };
  }
  throw new Error(`Unknown Hootsuite operation "${op}" (media.upload runs in the node)`);
}
