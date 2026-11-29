// SPDX-License-Identifier: AGPL-3.0-only
import { defineNode } from "@zerodot/node-sdk";
import { callMailgun, MAILGUN_CREDENTIAL, mailgunAccess } from "./api";
import { mailgunConfig } from "./config";
import { MAILGUN_ICON } from "./icon";
import { buildSend } from "./request";

export default defineNode({
  type: "mailgun.api",
  label: "Mailgun",
  description: "Send an email with Mailgun",
  category: "integration",
  app: "Mailgun",
  actions: [{ label: "Send an email", config: {} }],
  icon: "Mail01Icon",
  iconUrl: MAILGUN_ICON,
  config: mailgunConfig,
  defaultConfig: {
    fromEmail: "",
    toEmail: "",
    subject: "",
    text: "",
    html: "",
    options: {},
    timeoutMs: 30_000,
  },
  credentialTypes: [MAILGUN_CREDENTIAL],
  ports: { in: ["in"], out: ["out"] },
  subtitle: (config) =>
    typeof config.toEmail === "string" && config.toEmail !== "" ? config.toEmail : undefined,
  // The output is the answer of Mailgun: { id, message }.
  async run({ config, input, credential, signal }) {
    const access = mailgunAccess(credential);
    const data = await callMailgun(access, buildSend(config, access.emailDomain, input), {
      signal,
      timeoutMs: config.timeoutMs,
    });
    return { port: "out", data };
  },
});
