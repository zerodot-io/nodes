// SPDX-License-Identifier: AGPL-3.0-only
import { readBinary } from "@zerodot/node-sdk";
import type { Call } from "./api";
import type { MailgunConfig } from "./config";

/** Names with commas between. Empty parts go away. */
export const splitList = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** A JSON object from text. Empty text gives no object. */
function parseObject(text: string | undefined, name: string): Record<string, unknown> | undefined {
  if (!text?.trim()) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`Mailgun send: "${name}" must be JSON`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Mailgun send: "${name}" must be a JSON object`);
  }
  return Object.fromEntries(Object.entries(value));
}

/** A JSON object as a list of name and value. A value that is not text becomes JSON text. */
function jsonObject(text: string | undefined, name: string): [string, string][] {
  return Object.entries(parseObject(text, name) ?? {}).map(([key, entry]) => [
    key,
    typeof entry === "string" ? entry : JSON.stringify(entry),
  ]);
}

/** Mailgun wants an RFC 2822 date. This accepts any date text and gives UTC. */
export function deliveryTimeOf(text: string): string {
  const date = new Date(text.trim());
  if (Number.isNaN(date.getTime())) {
    throw new Error('Mailgun send: "deliveryTime" is not a date');
  }
  return date.toUTCString().replace(/GMT$/, "+0000");
}

/** The multipart form of a message, without the network. `input` has the binary data. */
export function buildForm(c: MailgunConfig, input: unknown): FormData {
  const form = new FormData();
  const { options } = c;
  const field = (name: string, value: string | undefined) => {
    if (value !== undefined && value.trim() !== "") form.append(name, value);
  };

  if (!c.fromEmail.trim()) throw new Error('Mailgun send needs "fromEmail"');
  if (splitList(c.toEmail).length === 0) throw new Error('Mailgun send needs "toEmail"');
  const template = options.template?.trim();
  if (!c.text?.trim() && !c.html?.trim() && !template) {
    throw new Error('Mailgun send needs "text", "html", or a template');
  }

  field("from", c.fromEmail.trim());
  field("to", splitList(c.toEmail).join(","));
  field("cc", splitList(c.ccEmail).join(","));
  field("bcc", splitList(c.bccEmail).join(","));
  field("subject", c.subject);
  field("text", c.text);
  field("html", c.html);
  field("h:Reply-To", options.replyTo?.trim());

  for (const tag of splitList(options.tags).slice(0, 3)) form.append("o:tag", tag);
  if (splitList(options.tags).length > 3) {
    throw new Error('Mailgun send: a message can have at most 3 "tags"');
  }
  if (options.deliveryTime?.trim()) {
    form.append("o:deliverytime", deliveryTimeOf(options.deliveryTime));
  }
  if (options.tracking && options.tracking !== "default") {
    form.append("o:tracking", options.tracking);
  }
  if (options.trackingClicks && options.trackingClicks !== "default") {
    form.append("o:tracking-clicks", options.trackingClicks);
  }
  if (options.trackingOpens && options.trackingOpens !== "default") {
    form.append("o:tracking-opens", options.trackingOpens);
  }
  if (options.testMode) form.append("o:testmode", "yes");
  if (options.requireTls) form.append("o:require-tls", "true");

  for (const [name, value] of jsonObject(options.customHeaders, "customHeaders")) {
    form.append(`h:${name}`, value);
  }
  for (const [name, value] of jsonObject(options.customVariables, "customVariables")) {
    form.append(`v:${name}`, value);
  }
  if (template) {
    form.append("template", template);
    field("t:version", options.templateVersion?.trim());
    const variables = parseObject(options.templateVariables, "templateVariables");
    if (variables && Object.keys(variables).length > 0) {
      form.append("t:variables", JSON.stringify(variables));
    }
  }

  for (const name of splitList(c.attachments)) {
    const file = readBinary(input, name);
    const blob = new Blob([Buffer.from(file.data, "base64")], { type: file.mimeType });
    form.append("attachment", blob, file.fileName || "unknown");
  }
  return form;
}

/** The Mailgun call to send a message. */
export function buildSend(c: MailgunConfig, emailDomain: string, input: unknown): Call {
  return {
    method: "POST",
    path: `/v3/${encodeURIComponent(emailDomain)}/messages`,
    form: buildForm(c, input),
  };
}
