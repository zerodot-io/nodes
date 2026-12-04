// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { callWhatsApp, segment, whatsappErrorOf } from "./api";
import { whatsappConfig } from "./config";
import { whatsappCredential, whatsappTriggerCredential } from "./credential";
import { credentialTypes, nodes } from "./index";
import {
  buildMediaDelete,
  buildMediaUpload,
  buildMediaUrlGet,
  buildRequest,
  buildSend,
  buildSendTemplate,
  sanitizePhoneNumber,
} from "./request";
import {
  checkWhatsappWebhook,
  filterStatuses,
  triggerConfig,
  verifyWhatsappRequest,
  whatsappSignature,
} from "./trigger";
import { buildSendAndWait, waitFormOf } from "./wait";

const signal = new AbortController().signal;
const credential = { type: "whatsapp.api", data: { accessToken: "TOK", businessAccountId: "BA1" } };
const triggerCredential = {
  type: "whatsapp.trigger",
  data: { appId: "APP1", appSecret: "shh" },
};

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

const cfg = (input: Record<string, unknown>) =>
  whatsappConfig.parse({ resource: "message", phoneNumberId: "P1", ...input });

type Call = { url: string; init: RequestInit };

/** Answers the calls in order. */
function mockFetch(answers: { body?: unknown; status?: number }[]) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[calls.length - 1] ?? { body: {} };
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const callOf = (calls: Call[], index: number): Call => {
  const call = calls[index];
  assert.ok(call);
  return call;
};

const jsonOf = (call: Call) => JSON.parse(String(call.init.body));

const textOf = (body: Record<string, unknown> | undefined): string =>
  String((body?.text as { body?: string } | undefined)?.body);

afterEach(() => mock.restoreAll());

describe("whatsapp package", () => {
  it("lists the nodes, the credentials, and one action for each operation", () => {
    assert.deepEqual(nodes.map((n) => n.type).sort(), ["trigger.whatsapp", "whatsapp.api"]);
    assert.deepEqual(credentialTypes.map((c) => c.type).sort(), [
      "whatsapp.api",
      "whatsapp.trigger",
    ]);
    const actions = def("whatsapp.api").actions ?? [];
    assert.equal(actions.length, 6);
    for (const action of actions) assert.ok(whatsappConfig.safeParse(action.config).success);
  });

  it("has the defaults of the reference", () => {
    const parsed = whatsappConfig.parse({});
    assert.equal(parsed.resource, "message");
    assert.equal(parsed.operation, "sendTemplate");
    assert.equal(parsed.messageType, "text");
    assert.equal(parsed.mediaPath, "useMediaLink");
    assert.equal(parsed.mediaPropertyName, "data");
  });

  it("rejects an operation of the wrong resource", () => {
    assert.equal(whatsappConfig.safeParse({ resource: "media", operation: "send" }).success, false);
  });
});

describe("message.send", () => {
  it("builds a text message and cleans the phone number", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        recipientPhoneNumber: "+1(555)123-4567",
        textBody: "Hi",
        additionalFields: { previewUrl: true },
      }),
    );
    assert.equal(request.method, "POST");
    assert.equal(request.path, "/P1/messages");
    assert.deepEqual(request.body, {
      messaging_product: "whatsapp",
      to: "15551234567",
      type: "text",
      text: { body: "Hi", preview_url: true },
    });
  });

  it("sanitizes only + - ( )", () => {
    assert.equal(sanitizePhoneNumber("+49 (30) 1-2"), "49 30 12");
  });

  it("builds a location message", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        messageType: "location",
        recipientPhoneNumber: "1",
        latitude: 10.5,
        longitude: -20,
        additionalFields: { nameAndAddress: { name: "HQ", address: "Main St" } },
      }),
    );
    assert.deepEqual(request.body?.location, {
      longitude: -20,
      latitude: 10.5,
      name: "HQ",
      address: "Main St",
    });
  });

  it("rejects a location without coordinates and a range outside the map", () => {
    assert.throws(() =>
      buildSend(cfg({ operation: "send", messageType: "location", recipientPhoneNumber: "1" })),
    );
    assert.equal(
      whatsappConfig.safeParse({ operation: "send", messageType: "location", latitude: 91 })
        .success,
      false,
    );
  });

  it("builds a contacts message", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        messageType: "contacts",
        recipientPhoneNumber: "1",
        name: { data: { formatted_name: "Ada Lovelace", first_name: "Ada" } },
        additionalFields: {
          birthday: "1815-12-10",
          addresses: { address: [{ type: "HOME", city: "London" }] },
          emails: { data: [{ type: "WORK", email: "ada@example.com" }] },
          organization: { data: { company: "Engine Co" } },
          phones: { data: [{ type: "CELL", phone: "+15550001", whatsapp_user_id: "15550001" }] },
          urls: { url: [{ type: "HOME", url: "https://example.com" }] },
        },
      }),
    );
    assert.deepEqual(request.body?.contacts, [
      {
        name: { formatted_name: "Ada Lovelace", first_name: "Ada" },
        addresses: [{ type: "HOME", city: "London" }],
        birthday: "1815-12-10",
        emails: [{ type: "WORK", email: "ada@example.com" }],
        org: { company: "Engine Co" },
        phones: [{ type: "CELL", phone: "+15550001", wa_id: "15550001" }],
        urls: [{ type: "HOME", url: "https://example.com" }],
      },
    ]);
  });

  it("needs a formatted name for a contact", () => {
    assert.throws(() =>
      buildSend(cfg({ operation: "send", messageType: "contacts", recipientPhoneNumber: "1" })),
    );
  });

  it("builds a media message from a link, with a caption", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        messageType: "image",
        recipientPhoneNumber: "1",
        mediaLink: "https://example.com/a.png",
        additionalFields: { mediaCaption: "Look" },
      }),
    );
    assert.deepEqual(request.body?.image, { link: "https://example.com/a.png", caption: "Look" });
    assert.equal(request.body?.type, "image");
  });

  it("builds a document message from an ID with a filename", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        messageType: "document",
        recipientPhoneNumber: "1",
        mediaPath: "useMediaId",
        mediaId: "M1",
        mediaFilename: "a.pdf",
      }),
    );
    assert.deepEqual(request.body?.document, { id: "M1", filename: "a.pdf" });
    assert.throws(() =>
      buildSend(
        cfg({
          operation: "send",
          messageType: "document",
          recipientPhoneNumber: "1",
          mediaPath: "useMediaId",
          mediaId: "M1",
        }),
      ),
    );
  });

  it("uses an uploaded file for binary data", () => {
    const request = buildSend(
      cfg({
        operation: "send",
        messageType: "document",
        recipientPhoneNumber: "1",
        mediaPath: "useBinaryData",
      }),
      { id: "UP1", fileName: "report.pdf" },
    );
    assert.deepEqual(request.body?.document, { id: "UP1", filename: "report.pdf" });
    assert.throws(() =>
      buildSend(
        cfg({
          operation: "send",
          messageType: "image",
          recipientPhoneNumber: "1",
          mediaPath: "useBinaryData",
        }),
      ),
    );
  });
});

describe("message.sendTemplate", () => {
  it("splits the template and sends no components when there are none", () => {
    const request = buildRequest(
      cfg({ operation: "sendTemplate", recipientPhoneNumber: "+1", template: "hello_world|en_US" }),
    );
    assert.equal(request.path, "/P1/messages");
    assert.deepEqual(request.body, {
      messaging_product: "whatsapp",
      to: "1",
      type: "template",
      template: { name: "hello_world", language: { code: "en_US" } },
    });
  });

  it("needs name|language", () => {
    assert.throws(() =>
      buildSendTemplate(
        cfg({ operation: "sendTemplate", recipientPhoneNumber: "1", template: "x" }),
      ),
    );
  });

  it("builds body, header, and button components", () => {
    const request = buildSendTemplate(
      cfg({
        operation: "sendTemplate",
        recipientPhoneNumber: "1",
        template: "order|en",
        components: {
          component: [
            {
              type: "body",
              bodyParameters: {
                parameter: [
                  { type: "text", text: "Ada" },
                  { type: "currency", code: "USD", amount_1000: 12.5, fallback_value: "$12.50" },
                  { type: "date_time", date_time: "2026-01-02T00:00:00Z" },
                ],
              },
            },
            {
              type: "header",
              headerParameters: {
                parameter: [{ type: "image", imageLink: "https://example.com/h.png" }],
              },
            },
            {
              type: "button",
              sub_type: "url",
              index: 1,
              buttonParameters: { parameter: { type: "text", text: "abc" } },
            },
          ],
        },
      }),
    );
    const template = request.body?.template as { components: unknown[] };
    assert.deepEqual(template.components, [
      {
        type: "body",
        parameters: [
          { type: "text", text: "Ada" },
          {
            type: "currency",
            currency: { code: "USD", fallback_value: "$12.50", amount_1000: 12_500 },
          },
          { type: "date_time", date_time: { fallback_value: "2026-01-02T00:00:00Z" } },
        ],
      },
      {
        type: "header",
        parameters: [{ type: "image", image: { link: "https://example.com/h.png" } }],
      },
      { type: "button", index: "1", sub_type: "url", parameters: [{ type: "text", text: "abc" }] },
    ]);
  });
});

describe("message.sendAndWait", () => {
  const base = cfg({
    operation: "sendAndWait",
    recipientPhoneNumber: "+1 555",
    message: "Ship it?",
  });

  it("puts one approve link in the text", () => {
    const request = buildSendAndWait(base, "https://p.io/r?sig=s");
    assert.equal(request.path, "/P1/messages");
    assert.deepEqual(request.body, {
      messaging_product: "whatsapp",
      text: { body: "Ship it?\n\n*✓ Approve:*\n_https://p.io/r?sig=s&approved=true_\n\n" },
      type: "text",
      to: "1 555",
    });
  });

  it("puts two links for a double approval", () => {
    const request = buildSendAndWait(
      { ...base, approvalOptions: { approvalType: "double", disapproveLabel: "No" } },
      "https://p.io/r?sig=s",
    );
    const text = textOf(request.body);
    assert.match(text, /\*✓ Approve:\*\n_https:\/\/p\.io\/r\?sig=s&approved=true_/);
    assert.match(text, /\*No:\*\n_https:\/\/p\.io\/r\?sig=s&approved=false_/);
  });

  it("gives one link for a form", () => {
    const request = buildSendAndWait({ ...base, responseType: "freeText" }, "https://p.io/r?sig=s");
    assert.match(textOf(request.body), /\*Respond:\*\n_https:\/\/p\.io\/r\?sig=s_/);
    assert.equal(waitFormOf({ responseType: "approval" }), null);
    assert.equal(waitFormOf({ responseType: "freeText" })?.fields[0]?.key, "text");
  });

  it("sends and waits in the node", async () => {
    const calls = mockFetch([{ body: { messages: [{ id: "w1" }] } }]);
    const before = Date.now();
    const node = def("whatsapp.api");
    const result = await node.run({
      config: node.config.parse(base),
      input: null,
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
      resumeUrl: "https://p.io/r?sig=s",
    });
    assert.equal(callOf(calls, 0).url, "https://graph.facebook.com/v23.0/P1/messages");
    assert.deepEqual(result.data, { data: { timedOut: true } });
    assert.ok((result.waitUntil ?? 0) >= before + 167 * 3_600_000);
  });

  it("fails without a resume URL", async () => {
    const node = def("whatsapp.api");
    await assert.rejects(
      async () =>
        await node.run({
          config: node.config.parse(base),
          input: null,
          credential,
          signal,
          scope: {},
          sandbox: null,
          tables: null,
          resumeUrl: null,
        }),
      /cannot ask for an answer/,
    );
  });
});

describe("media labels and trigger text", () => {
  it("labels the mediaUrlGet operation as Get URL", () => {
    const labels = whatsappConfig.shape.operation.meta()?.labels as Record<string, string>;
    assert.equal(labels.mediaUrlGet, "Get URL");
  });

  it("does not say that a second trigger replaces the first", () => {
    const description = String(triggerConfig.shape.updates.meta()?.description);
    assert.doesNotMatch(description, /replaces/);
    assert.match(description, /activation fails/);
  });
});

describe("media", () => {
  it("builds the upload, get, and delete calls", () => {
    assert.deepEqual(buildMediaUpload(cfg({ resource: "media", operation: "mediaUpload" })), {
      method: "POST",
      path: "/P1/media",
    });
    assert.deepEqual(
      buildMediaUrlGet(cfg({ resource: "media", operation: "mediaUrlGet", mediaGetId: "M/1" })),
      { method: "GET", path: "/M%2F1" },
    );
    assert.deepEqual(
      buildMediaDelete(cfg({ resource: "media", operation: "mediaDelete", mediaDeleteId: "M2" })),
      { method: "DELETE", path: "/M2" },
    );
    assert.throws(() => buildMediaUrlGet(cfg({ resource: "media", operation: "mediaUrlGet" })));
  });

  const binaryInput = {
    binary: {
      data: {
        data: Buffer.from("hello").toString("base64"),
        mimeType: "text/plain",
        fileName: "a.txt",
      },
    },
  };
  const run = async (config: Record<string, unknown>, input: unknown = null) => {
    const node = def("whatsapp.api");
    return await node.run({
      config: node.config.parse(config),
      input,
      credential,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
    });
  };

  it("uploads a file as a form with the token in a header", async () => {
    const calls = mockFetch([{ body: { id: "NEW" } }]);
    const result = await run(
      { resource: "media", operation: "mediaUpload", phoneNumberId: "P1" },
      binaryInput,
    );
    assert.deepEqual(result.data, { id: "NEW" });
    const call = callOf(calls, 0);
    assert.equal(call.url, "https://graph.facebook.com/v23.0/P1/media");
    assert.equal(call.init.method, "POST");
    assert.equal((call.init.headers as Record<string, string>).authorization, "Bearer TOK");
    const form = call.init.body as FormData;
    assert.equal(form.get("messaging_product"), "whatsapp");
    assert.equal(form.get("type"), "text/plain");
    assert.equal((form.get("file") as File).name, "a.txt");
  });

  it("uses the file name from additionalFields", async () => {
    const calls = mockFetch([{ body: { id: "NEW" } }]);
    await run(
      {
        resource: "media",
        operation: "mediaUpload",
        phoneNumberId: "P1",
        additionalFields: { mediaFileName: "b.txt" },
      },
      binaryInput,
    );
    assert.equal(((callOf(calls, 0).init.body as FormData).get("file") as File).name, "b.txt");
  });

  it("gets and deletes a file", async () => {
    const calls = mockFetch([
      { body: { id: "M1", url: "https://x" } },
      { body: { success: true } },
    ]);
    const got = await run({ resource: "media", operation: "mediaUrlGet", mediaGetId: "M1" });
    assert.deepEqual(got.data, { id: "M1", url: "https://x" });
    assert.equal(callOf(calls, 0).init.method, "GET");
    assert.equal(callOf(calls, 0).url, "https://graph.facebook.com/v23.0/M1");
    const deleted = await run({ resource: "media", operation: "mediaDelete", mediaDeleteId: "M1" });
    assert.deepEqual(deleted.data, { success: true });
    assert.equal(callOf(calls, 1).init.method, "DELETE");
  });

  it("uploads first, then sends the message with the new ID", async () => {
    const calls = mockFetch([{ body: { id: "UP9" } }, { body: { messages: [{ id: "w" }] } }]);
    await run(
      {
        operation: "send",
        phoneNumberId: "P1",
        recipientPhoneNumber: "1",
        messageType: "document",
        mediaPath: "useBinaryData",
      },
      binaryInput,
    );
    assert.equal(callOf(calls, 0).url, "https://graph.facebook.com/v23.0/P1/media");
    assert.equal(callOf(calls, 1).url, "https://graph.facebook.com/v23.0/P1/messages");
    assert.deepEqual(jsonOf(callOf(calls, 1)).document, { id: "UP9", filename: "a.txt" });
    assert.equal(
      (callOf(calls, 1).init.headers as Record<string, string>)["content-type"],
      "application/json",
    );
  });
});

describe("ids", () => {
  it("rejects an empty ID and the dot segments", () => {
    for (const value of ["", "  ", ".", ".."]) assert.throws(() => segment(value));
    assert.equal(segment(" a/b "), "a%2Fb");
    assert.throws(() =>
      buildMediaDelete(cfg({ resource: "media", operation: "mediaDelete", mediaDeleteId: ".." })),
    );
  });
});

describe("errors", () => {
  it("names the message type for an invalid ID and an invalid URL", () => {
    const id = whatsappErrorOf(
      "x",
      400,
      {
        error: {
          message: "(#100) abc is not a valid whatsapp business account media attachment ID",
        },
      },
      "image",
    );
    assert.match(id.message, /^Invalid image ID\. abc is not a valid/);
    const url = whatsappErrorOf(
      "x",
      400,
      { error: { message: "(#100) foo is not a valid URI." } },
      "video",
    );
    assert.match(url.message, /^Invalid video URL/);
  });

  it("strips the error code and gives help on a 500", async () => {
    assert.match(whatsappErrorOf("x", 500, null).message, /test number/);
    mockFetch([
      { status: 400, body: { error: { message: "(#131030) Not allowed", code: 131030 } } },
    ]);
    await assert.rejects(
      async () =>
        await callWhatsApp(
          { accessToken: "TOK", businessAccountId: "B" },
          { method: "GET", path: "/P1" },
          { signal, timeoutMs: 1000, version: "v23.0" },
        ),
      (error: Error) =>
        /Not allowed/.test(error.message) &&
        !/#131030/.test(error.message) &&
        !error.message.includes("TOK"),
    );
  });
});

describe("credentials", () => {
  it("tests the access token with the business account", async () => {
    const calls = mockFetch([{ body: { id: "BA1", name: "Biz" } }]);
    await whatsappCredential.test?.(credential);
    const call = callOf(calls, 0);
    assert.equal(call.url, "https://graph.facebook.com/v23.0/BA1?fields=id%2Cname");
    assert.equal((call.init.headers as Record<string, string>).authorization, "Bearer TOK");
  });

  it("fails for a bad token", async () => {
    mockFetch([
      { status: 401, body: { error: { message: "Invalid OAuth access token", code: 190 } } },
    ]);
    await assert.rejects(async () => await whatsappCredential.test?.(credential), /Invalid OAuth/);
  });

  it("tests the app credential with the app token call", async () => {
    const calls = mockFetch([{ body: { access_token: "APPTOK" } }]);
    await whatsappTriggerCredential.test?.(triggerCredential);
    const call = callOf(calls, 0);
    assert.equal(call.url, "https://graph.facebook.com/v19.0/oauth/access_token");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(String(call.init.body))), {
      client_id: "APP1",
      client_secret: "shh",
      grant_type: "client_credentials",
    });
  });

  it("needs the right credential type", async () => {
    const node = def("whatsapp.api");
    await assert.rejects(
      async () =>
        await node.run({
          config: node.config.parse({ operation: "send" }),
          input: null,
          credential: triggerCredential,
          signal,
          scope: {},
          sandbox: null,
          tables: null,
        }),
      /needs a WhatsApp credential/,
    );
  });
});

describe("trigger", () => {
  const trigger = def("trigger.whatsapp");
  const webhook = trigger.webhook;
  if (!webhook) throw new Error("no webhook");
  const context = {
    config: { updates: ["messages"] },
    credential: triggerCredential,
    url: "https://z.io/hooks/abc",
    workflow: { id: "w", name: "W" },
    node: { id: "NODE1", name: "T" },
    state: null,
    signal,
  };
  const body = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          { field: "messages", value: { messages: [{ id: "m1" }] } },
          { field: "messages", value: { statuses: [{ status: "read" }] } },
        ],
      },
    ],
  };
  const signed = (payload: unknown, secret = "shh") => {
    const rawBody = JSON.stringify(payload);
    return {
      method: "POST",
      headers: { "x-hub-signature-256": whatsappSignature(secret, rawBody) },
      query: {},
      body: payload,
      rawBody,
    };
  };

  it("answers the challenge when the verify token is the node ID", async () => {
    const verdict = await webhook.receive({
      ...context,
      request: {
        method: "GET",
        headers: {},
        query: {
          "hub.mode": "subscribe",
          "hub.challenge": "1158201444",
          "hub.verify_token": "NODE1",
        },
        body: null,
      },
    });
    assert.deepEqual(verdict, { verdict: "ignore", response: { status: 200, body: "1158201444" } });
  });

  it("refuses a wrong verify token", async () => {
    const verdict = await webhook.receive({
      ...context,
      request: {
        method: "GET",
        headers: {},
        query: { "hub.challenge": "1", "hub.verify_token": "other" },
        body: null,
      },
    });
    assert.equal(verdict.verdict, "forbidden");
  });

  it("checks the signature of an event", async () => {
    const good = await webhook.receive({ ...context, request: signed(body) });
    assert.equal(good.verdict, "accept");
    const bad = await webhook.receive({ ...context, request: signed(body, "wrong") });
    assert.equal(bad.verdict, "forbidden");
    assert.equal(verifyWhatsappRequest("shh", { headers: {}, rawBody: "x" }), false);
  });

  it("gives one item for each change, with its field", () => {
    const verdict = checkWhatsappWebhook(triggerConfig.parse({ updates: ["messages"] }), body);
    assert.deepEqual(verdict, {
      verdict: "accept",
      input: [
        { messages: [{ id: "m1" }], field: "messages" },
        { statuses: [{ status: "read" }], field: "messages" },
      ],
    });
  });

  it("ignores another object and an empty result", () => {
    const config = triggerConfig.parse({ updates: ["messages"] });
    assert.equal(checkWhatsappWebhook(config, { object: "page" }).verdict, "ignore");
    const onlyStatus = { ...body, entry: [{ id: "1", changes: [body.entry[0]?.changes[1]] }] };
    assert.equal(
      checkWhatsappWebhook(
        triggerConfig.parse({ updates: ["messages"], options: { messageStatusUpdates: [] } }),
        onlyStatus,
      ).verdict,
      "ignore",
    );
  });

  it("filters the statuses", () => {
    const events = [
      { field: "messages", statuses: [{ status: "sent" }] },
      { field: "messages", statuses: [{ status: "read" }] },
      { field: "messages" },
    ];
    assert.equal(filterStatuses(events, undefined).length, 3);
    assert.equal(filterStatuses(events, ["all"]).length, 3);
    assert.equal(filterStatuses(events, []).length, 1);
    assert.deepEqual(
      filterStatuses(events, ["read"]).map((event) => event.statuses?.[0]?.status),
      ["read", undefined],
    );
    assert.deepEqual(
      triggerConfig.parse({ updates: [], options: {} }).options?.messageStatusUpdates,
      ["all"],
    );
  });

  it("subscribes the app on activate", async () => {
    const calls = mockFetch([
      { body: { access_token: "APPTOK" } },
      { body: { data: [] } },
      { body: { access_token: "APPTOK" } },
      { body: { success: true } },
    ]);
    await webhook.activate?.({ ...context, config: { updates: ["messages", "security"] } });
    const list = callOf(calls, 1);
    assert.equal(list.url, "https://graph.facebook.com/v19.0/APP1/subscriptions");
    assert.equal(list.init.method, "GET");
    assert.equal((list.init.headers as Record<string, string>).authorization, "Bearer APPTOK");
    const create = callOf(calls, 3);
    assert.equal(create.init.method, "POST");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(String(create.init.body))), {
      object: "whatsapp_business_account",
      callback_url: "https://z.io/hooks/abc",
      verify_token: "NODE1",
      fields: '["messages","security"]',
      include_values: "true",
    });
  });

  it("does not subscribe again when the subscription exists", async () => {
    const calls = mockFetch([
      { body: { access_token: "APPTOK" } },
      {
        body: {
          data: [
            {
              object: "whatsapp_business_account",
              callback_url: "https://z.io/hooks/abc",
              active: true,
              fields: [{ name: "messages" }],
            },
          ],
        },
      },
    ]);
    await webhook.activate?.(context);
    assert.equal(calls.length, 2);
  });

  it("fails when another webhook has the subscription", async () => {
    mockFetch([
      { body: { access_token: "APPTOK" } },
      {
        body: {
          data: [
            {
              object: "whatsapp_business_account",
              callback_url: "https://other.io/hook",
              active: true,
              fields: [{ name: "messages" }],
            },
          ],
        },
      },
    ]);
    await assert.rejects(async () => await webhook.activate?.(context), /already has a webhook/);
  });

  it("needs at least one update to activate", async () => {
    await assert.rejects(
      async () => await webhook.activate?.({ ...context, config: { updates: [] } }),
      /updates/,
    );
  });

  it("fails when another webhook has a subscription with other fields", async () => {
    const calls = mockFetch([
      { body: { access_token: "APPTOK" } },
      {
        body: {
          data: [
            {
              object: "whatsapp_business_account",
              callback_url: "https://other.io/hook",
              active: true,
              fields: [{ name: "security" }],
            },
          ],
        },
      },
    ]);
    await assert.rejects(async () => await webhook.activate?.(context), /already has a webhook/);
    assert.equal(calls.length, 2);
  });

  it("removes the subscription on deactivate when it is ours", async () => {
    const calls = mockFetch([
      { body: { access_token: "APPTOK" } },
      {
        body: {
          data: [
            {
              object: "whatsapp_business_account",
              callback_url: "https://z.io/hooks/abc",
              active: true,
              fields: [{ name: "messages" }],
            },
          ],
        },
      },
      { body: { access_token: "APPTOK" } },
      { body: { success: true } },
    ]);
    await webhook.deactivate?.(context);
    const call = callOf(calls, 3);
    assert.equal(call.init.method, "DELETE");
    assert.equal(call.url, "https://graph.facebook.com/v19.0/APP1/subscriptions");
    assert.deepEqual(Object.fromEntries(new URLSearchParams(String(call.init.body))), {
      object: "whatsapp_business_account",
    });
  });

  it("keeps the subscription of another webhook on deactivate", async () => {
    const calls = mockFetch([
      { body: { access_token: "APPTOK" } },
      {
        body: {
          data: [
            {
              object: "whatsapp_business_account",
              callback_url: "https://other.io/hook",
              active: true,
              fields: [{ name: "messages" }],
            },
          ],
        },
      },
    ]);
    await webhook.deactivate?.(context);
    assert.equal(calls.length, 2);
  });

  it("passes the events through", async () => {
    const result = await trigger.run({
      config: {},
      input: [{ field: "messages" }],
      credential: null,
      signal,
      scope: {},
      sandbox: null,
      tables: null,
    });
    assert.deepEqual(result, { port: "out", data: [{ field: "messages" }] });
  });
});
