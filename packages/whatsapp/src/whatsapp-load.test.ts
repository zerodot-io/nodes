// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { loadOptionsProblems } from "@zerodot/node-sdk";
import { nodes } from "./index";

const signal = new AbortController().signal;
const credential = { type: "whatsapp.api", data: { accessToken: "TOK", businessAccountId: "BA1" } };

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

afterEach(() => mock.restoreAll());

const loadCtx = (extra: Record<string, unknown> = {}) => ({
  config: {},
  path: ["phoneNumberId"],
  credential,
  signal,
  ...extra,
});

const loader = (name: string) => {
  const node = nodes.find((entry) => entry.type === "whatsapp.api");
  const found = node?.loadOptions?.[name];
  if (!found) throw new Error(`no loader ${name}`);
  return found;
};

describe("whatsapp load options", () => {
  it("has no problems in the field meta", () => {
    for (const node of nodes) assert.deepEqual(loadOptionsProblems(node), []);
  });

  it("loads the phone numbers, sorted, with the ID as value", async () => {
    const calls = mockFetch([
      {
        body: {
          data: [
            { id: "2", display_phone_number: "+1 555 2", verified_name: "Zed" },
            { id: "1", display_phone_number: "+1 555 1", verified_name: "Acme" },
          ],
        },
      },
    ]);
    const result = await loader("getPhoneNumbers")(loadCtx());
    assert.equal(callOf(calls, 0).url, "https://graph.facebook.com/v23.0/BA1/phone_numbers");
    assert.equal(callOf(calls, 0).init.method, "GET");
    assert.deepEqual(result, {
      options: [
        { label: "+1 555 1 - Acme", value: "1" },
        { label: "+1 555 2 - Zed", value: "2" },
      ],
      nextCursor: null,
    });
  });

  it("loads the templates as name|language and pages with the cursor", async () => {
    const calls = mockFetch([
      {
        body: {
          data: [
            { name: "welcome", language: "en_US" },
            { name: "hello_world", language: "en_US" },
          ],
          paging: { next: "https://next", cursors: { after: "CUR" } },
        },
      },
      { body: { data: [{ name: "zz", language: "de" }] } },
    ]);
    const first = await loader("getTemplates")(loadCtx({ config: { apiVersion: "v24.0" } }));
    assert.equal(
      callOf(calls, 0).url,
      "https://graph.facebook.com/v24.0/BA1/message_templates?fields=name%2Clanguage",
    );
    assert.deepEqual(first, {
      options: [
        { label: "hello_world - en_US", value: "hello_world|en_US" },
        { label: "welcome - en_US", value: "welcome|en_US" },
      ],
      nextCursor: "CUR",
    });
    const second = await loader("getTemplates")(loadCtx({ cursor: "CUR" }));
    assert.match(callOf(calls, 1).url, /after=CUR/);
    assert.deepEqual(second, {
      options: [{ label: "zz - de", value: "zz|de" }],
      nextCursor: null,
    });
  });

  it("returns no options without a business account ID", async () => {
    const calls = mockFetch([]);
    const result = await loader("getTemplates")(
      loadCtx({ credential: { type: "whatsapp.api", data: { accessToken: "T" } } }),
    );
    assert.deepEqual(result, []);
    assert.equal(calls.length, 0);
  });
});
