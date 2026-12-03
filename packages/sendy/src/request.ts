// SPDX-License-Identifier: AGPL-3.0-only
import type { SendyRequest } from "./api";
import type { SendyConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Sendy ${operation} needs "${name}"`);
  return trimmed;
};

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const boolString = (value: boolean | undefined): string | undefined =>
  value ? "true" : undefined;

/** The Sendy API request for one operation, without the network. */
export function buildRequest(config: SendyConfig): SendyRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "subscriber.subscribe":
      return {
        path: "/subscribe",
        apiKey: true,
        body: {
          email: need(config.email, "email", op),
          list: need(config.listId, "listId", op),
          name: optionalString(config.name),
          country: optionalString(config.country),
          ipaddress: optionalString(config.ipaddress),
          referrer: optionalString(config.referrer),
          gdpr: boolString(config.gdpr),
          silent: boolString(config.silent),
          boolean: "true",
        },
      };
    case "subscriber.unsubscribe":
      return {
        path: "/unsubscribe",
        apiKey: false,
        body: {
          email: need(config.email, "email", op),
          list: need(config.listId, "listId", op),
          boolean: "true",
        },
      };
    case "subscriber.status":
      return {
        path: "/api/subscribers/subscription-status.php",
        apiKey: true,
        body: {
          email: need(config.email, "email", op),
          list_id: need(config.listId, "listId", op),
        },
      };
    case "subscriber.activeCount":
      return {
        path: "/api/subscribers/active-subscriber-count.php",
        apiKey: true,
        body: {
          list_id: need(config.listId, "listId", op),
        },
      };
    case "subscriber.delete":
      return {
        path: "/api/subscribers/delete.php",
        apiKey: true,
        body: {
          list_id: need(config.listId, "listId", op),
          email: need(config.email, "email", op),
        },
      };
    case "campaign.create": {
      const sendCampaign = config.sendCampaign;
      const listIds = optionalString(config.listIds);
      const segmentIds = optionalString(config.segmentIds);
      const brandId = optionalString(config.brandId);
      if (sendCampaign && !listIds && !segmentIds) {
        throw new Error(`Sendy ${op} needs "listIds" or "segmentIds" when sending`);
      }
      if (!sendCampaign && !brandId) {
        throw new Error(`Sendy ${op} needs "brandId" when creating a draft`);
      }
      return {
        path: "/api/campaigns/create.php",
        apiKey: true,
        body: {
          from_name: need(config.fromName, "fromName", op),
          from_email: need(config.fromEmail, "fromEmail", op),
          reply_to: need(config.replyTo, "replyTo", op),
          title: need(config.title, "title", op),
          subject: need(config.subject, "subject", op),
          html_text: need(config.htmlText, "htmlText", op),
          plain_text: optionalString(config.plainText),
          list_ids: listIds,
          segment_ids: segmentIds,
          exclude_list_ids: optionalString(config.excludeListIds),
          exclude_segments_ids: optionalString(config.excludeSegmentIds),
          brand_id: brandId,
          query_string: optionalString(config.queryString),
          track_opens: config.trackOpens !== undefined ? String(config.trackOpens) : undefined,
          track_clicks: config.trackClicks !== undefined ? String(config.trackClicks) : undefined,
          send_campaign: sendCampaign ? "1" : "0",
          schedule_date_time: optionalString(config.scheduleDateTime),
          schedule_timezone: optionalString(config.scheduleTimezone),
        },
      };
    }
  }

  throw new Error(`Unknown Sendy operation "${op}"`);
}
