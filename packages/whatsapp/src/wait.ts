// SPDX-License-Identifier: AGPL-3.0-only
import type { WaitForm } from "@zerodot/node-sdk";
import { segment, type WhatsAppRequest } from "./api";
import type { WhatsAppConfig } from "./config";
import { sanitizePhoneNumber } from "./request";

export const DEFAULT_WAIT_HOURS = 168;
const DEFAULT_APPROVE = "✓ Approve";
const DEFAULT_DISAPPROVE = "✗ Decline";

/** The form of the resume page. Approval needs none: the link carries the answer. */
export function waitFormOf(config: Record<string, unknown>): WaitForm | null {
  const { responseType, formFields, options } = config as Pick<
    WhatsAppConfig,
    "responseType" | "formFields" | "options"
  >;
  const base = {
    title: options?.responseFormTitle,
    description: options?.responseFormDescription,
    buttonLabel: options?.responseFormButtonLabel,
  };
  if (responseType === "freeText") {
    // The answer is returned as `text`.
    return {
      ...base,
      fields: [{ fieldLabel: "Response", key: "text", fieldType: "textarea", requiredField: true }],
    };
  }
  if (responseType === "customForm") return { ...base, fields: formFields ?? [] };
  return null;
}

/**
 * The call for `sendAndWait`. WhatsApp has no link buttons in a text message, so the links are
 * in the text: the message, then each label in bold and its link in italics.
 */
export function buildSendAndWait(config: WhatsAppConfig, resumeUrl: string): WhatsAppRequest {
  const label = "message.sendAndWait";
  const phoneNumberId = config.phoneNumberId?.trim();
  if (!phoneNumberId) throw new Error(`WhatsApp ${label} needs "phoneNumberId"`);
  const recipient = config.recipientPhoneNumber?.trim();
  if (!recipient) throw new Error(`WhatsApp ${label} needs "recipientPhoneNumber"`);
  if (!config.message) throw new Error(`WhatsApp ${label} needs "message"`);
  let links: { label: string; url: string }[];
  if (config.responseType === "approval") {
    const {
      approvalType = "single",
      approveLabel = DEFAULT_APPROVE,
      disapproveLabel = DEFAULT_DISAPPROVE,
    } = config.approvalOptions ?? {};
    links = [{ label: approveLabel, url: `${resumeUrl}&approved=true` }];
    if (approvalType === "double") {
      links.push({ label: disapproveLabel, url: `${resumeUrl}&approved=false` });
    }
  } else {
    links = [{ label: config.options?.messageButtonLabel ?? "Respond", url: resumeUrl }];
  }
  const buttons = links.map((link) => `*${link.label}:*\n_${link.url}_\n\n`).join("");
  return {
    method: "POST",
    path: `/${segment(phoneNumberId)}/messages`,
    body: {
      messaging_product: "whatsapp",
      text: { body: `${config.message}\n\n${buttons}` },
      type: "text",
      to: sanitizePhoneNumber(recipient),
    },
  };
}

/** When the wait ends without an answer. */
export const waitDeadline = (config: WhatsAppConfig) =>
  Date.now() + (config.options?.limitWaitTimeHours ?? DEFAULT_WAIT_HOURS) * 3_600_000;
