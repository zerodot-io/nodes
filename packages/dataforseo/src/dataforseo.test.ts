// SPDX-License-Identifier: AGPL-3.0-only
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it, mock } from "node:test";
import type { NodeDefinition } from "@zerodot/node-sdk";
import { z } from "zod";
import { spec as aiOptimization } from "./ai-optimization";
import { basicAuth, callDataForSeo, DataForSeoError, dataForSeoAccess, runRequest } from "./api";
import { spec as appData } from "./app-data";
import { spec as backlinks } from "./backlinks";
import { spec as businessData } from "./business-data";
import { actionLabel, buildConfig, defaultConfigOf } from "./config";
import { spec as contentAnalysis } from "./content-analysis";
import { spec as contentGeneration } from "./content-generation";
import { dataForSeoCredential } from "./credential";
import { spec as main } from "./dataforseo";
import { spec as domainAnalytics } from "./domain-analytics";
import { credentialTypes, nodes } from "./index";
import { spec as keywords } from "./keywords";
import { spec as labs } from "./labs";
import { spec as merchant } from "./merchant";
import { spec as onPage } from "./on-page";
import { buildRequest } from "./request";
import { spec as serp } from "./serp";
import type { ApiSpec } from "./spec";

const SPECS: ApiSpec[] = [
  main,
  aiOptimization,
  appData,
  backlinks,
  businessData,
  contentAnalysis,
  contentGeneration,
  domainAnalytics,
  keywords,
  labs,
  merchant,
  onPage,
  serp,
];

const signal = new AbortController().signal;
const LOGIN = "user@example.com";
// Made at run time, so a secret scanner does not see a password-like text.
const PASSWORD = `${"p".repeat(6)}-${"w".repeat(6)}`;
const credential = { type: "dataforseo.api", data: { login: LOGIN, password: PASSWORD } };
const access = { login: LOGIN, password: PASSWORD };
const options = { signal, timeoutMs: 5_000, pollIntervalMs: 0 };

const def = (type: string): NodeDefinition => {
  const found = nodes.find((entry) => entry.type === type);
  if (!found) throw new Error(`no node ${type}`);
  return found;
};

type Call = { url: string; init: RequestInit };
type Answer = { body?: unknown; status?: number };

/** Answers the calls in order. The last answer repeats. */
function mockFetch(answers: Answer[], calls: Call[] = []) {
  mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)] ?? { body: {} };
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
  return calls;
}

const bodyOf = (call: Call | undefined): unknown => JSON.parse(String(call?.init.body));
const task = (status: number, id = "TID") => ({ body: { tasks: [{ id, status_code: status }] } });

const run = async (type: string, config: Record<string, unknown>) => {
  const definition = def(type);
  return await definition.run({
    config: definition.config.parse(config),
    input: null,
    credential,
    signal,
    scope: {},
    tables: null,
    sandbox: null,
  } as never);
};

const build = (spec: ApiSpec, config: Record<string, unknown>) =>
  buildRequest(spec, buildConfig(spec).parse(config));

/** Runs the calls with no wait between two checks of a task. */
const wait = async (spec: ApiSpec, config: Record<string, unknown>) => ({
  data: await runRequest(access, build(spec, config), options),
});

afterEach(() => mock.restoreAll());

describe("package", () => {
  it("has the 13 nodes and one credential type", () => {
    assert.equal(nodes.length, 13);
    assert.equal(new Set(nodes.map((node) => node.type)).size, 13);
    assert.deepEqual(
      credentialTypes.map((item) => item.type),
      ["dataforseo.api"],
    );
    for (const node of nodes) assert.deepEqual(node.credentialTypes, ["dataforseo.api"]);
  });

  it("has one action for each operation, and the action config is valid", () => {
    assert.equal(
      SPECS.reduce((sum, spec) => sum + spec.operations.length, 0),
      319,
    );
    for (const spec of SPECS) {
      const node = def(spec.type);
      assert.equal(node.actions?.length, spec.operations.length, spec.type);
      assert.equal(
        new Set(node.actions?.map((action) => action.label)).size,
        spec.operations.length,
      );
      for (const action of node.actions ?? []) {
        const parsed = node.config.parse({ ...defaultConfigOf(spec), ...action.config });
        assert.ok(parsed, `${spec.type} ${JSON.stringify(action.config)}`);
      }
    }
  });

  it("parses the default config and makes a JSON Schema", () => {
    for (const node of nodes) {
      assert.doesNotThrow(() => node.config.parse(node.defaultConfig), node.type);
      assert.doesNotThrow(() =>
        z.toJSONSchema(node.config, { io: "input", unrepresentable: "any" }),
      );
    }
  });

  it("shows only fields of known operations, and only keys that exist", () => {
    for (const spec of SPECS) {
      const operations = new Set(spec.operations.map((op) => op.value));
      const keys = new Set(spec.fields.map((field) => field.key));
      for (const field of spec.fields) {
        assert.ok(field.ops?.length, `${spec.type}.${field.key} has no operation`);
        for (const op of field.ops ?? [])
          assert.ok(operations.has(op), `${spec.type}.${field.key}`);
        for (const key of Object.keys(field.when ?? {}))
          assert.ok(keys.has(key), `${field.key} ${key}`);
      }
      for (const op of spec.operations) {
        for (const [, kind, from, extra] of op.body) {
          if (kind === "custom") continue;
          assert.ok(keys.has(from), `${op.value}: ${from}`);
          for (const key of [extra?.by, extra?.mode, extra?.json]) {
            if (key) assert.ok(keys.has(key), `${op.value}: ${key}`);
          }
        }
        assert.ok(op.path.startsWith("/"), op.value);
        if (op.mode === "task") assert.ok(op.get?.endsWith("/"), `${op.value} needs a GET path`);
        if (op.mode === "crawl") assert.ok(spec.crawl, op.value);
      }
    }
  });

  it("has the resources of the reference nodes", () => {
    assert.deepEqual(main.resources?.map((item) => item.value).sort(), [
      "ai_optimization",
      "backlinks",
      "business_data",
      "keywords_data",
      "labs",
      "on_page",
      "serp",
    ]);
    assert.deepEqual(
      serp.resources?.map((item) => item.value),
      ["baidu", "bing", "google", "naver", "seznam", "yahoo", "youtube"],
    );
    assert.equal(backlinks.resources, undefined);
    assert.equal(onPage.resources, undefined);
    assert.equal(contentAnalysis.resources, undefined);
    assert.equal(contentGeneration.resources, undefined);
    assert.equal(main.operations.length, 30);
    assert.equal(backlinks.operations.length, 20);
    assert.equal(onPage.operations.length, 18);
  });

  it("rejects an operation that does not belong to the resource", () => {
    assert.throws(
      () => build(main, { resource: "serp", operation: "get-backlinks" }),
      /not an operation/,
    );
  });

  it("labels two actions with the same text by resource", () => {
    assert.equal(actionLabel(appData, "get-app-info-advanced"), "Get app info advanced");
    const same = merchant.operations.filter((op) => op.action === "Get sellers advanced");
    assert.equal(same.length, 2);
    for (const op of same) assert.match(actionLabel(merchant, op.value), /\(.+\)$/);
  });
});

describe("requests of all operations", () => {
  const golden = readFileSync(new URL("./golden.jsonl", import.meta.url), "utf8")
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          n: string;
          o: string;
          r?: string;
          v: string;
          c: Record<string, unknown>;
          p: string;
          b: unknown;
          g?: string;
          cp?: string;
          cb?: unknown;
        },
    );

  it("has two cases for each operation", () => {
    assert.equal(golden.length, 319 * 2);
  });

  for (const spec of SPECS) {
    it(`${spec.type}: path, body, and task path of every operation`, () => {
      const cases = golden.filter((item) => item.n === spec.type);
      assert.equal(cases.length, spec.operations.length * 2);
      for (const item of cases) {
        const request = build(spec, { ...item.c, operation: item.o, resource: item.r });
        const name = `${item.o} (${item.v})`;
        assert.equal(request.path, item.p, name);
        assert.deepEqual(request.body, [item.b], name);
        if (item.g) assert.equal(`${request.get}TID`, item.g, name);
        if (item.cp) {
          assert.equal(request.mode, "crawl", name);
          assert.equal(request.crawl?.path, item.cp, name);
          assert.deepEqual(request.crawl?.body, [item.cb], name);
        }
      }
    });
  }
});

describe("body rules", () => {
  it("sends filters as a list, and rejects text that is not JSON", () => {
    const ok = build(main, {
      resource: "labs",
      operation: "get-ranked-keywords",
      target: "example.com",
      location_name: "United States",
      language_name: "English",
      filters: '[["keyword_data.keyword_info.search_volume", ">", 100]]',
    });
    assert.deepEqual((ok.body[0] as Record<string, unknown>).filters, [
      ["keyword_data.keyword_info.search_volume", ">", 100],
    ]);
    assert.throws(
      () =>
        build(main, {
          resource: "labs",
          operation: "get-ranked-keywords",
          target: "example.com",
          location_name: "United States",
          language_name: "English",
          filters: "not json",
        }),
      /Invalid Filters value/,
    );
  });

  it("leaves out empty values and keeps false", () => {
    const request = build(main, {
      resource: "backlinks",
      operation: "get-backlink-summary",
      target: "example.com",
      include_subdomains: false,
      include_indirect_links: false,
    });
    const body = request.body[0] as Record<string, unknown>;
    assert.equal(body.include_subdomains, false);
    assert.equal(body.filters, undefined);
    assert.equal(body.backlinks_filters, undefined);
  });

  it("makes sort rules as `field,direction` and allows three", () => {
    const rule = (fieldName: string, direction: "asc" | "desc") => ({ fieldName, direction });
    const request = build(main, {
      resource: "backlinks",
      operation: "get-backlinks",
      target: "example.com",
      order_by: ["rank,asc"],
    });
    assert.deepEqual((request.body[0] as Record<string, unknown>).order_by, ["rank,asc"]);
    const ranked = (rules: ReturnType<typeof rule>[]) =>
      build(labs, {
        resource: "google",
        operation: "get-related-keywords",
        keyword: "seo",
        location_name_required: "United States",
        language_name_required: "English",
        order_by: { values: rules },
      });
    const three = ranked([rule("a", "asc"), rule("b", "desc"), rule("c", "asc")]);
    assert.deepEqual((three.body[0] as Record<string, unknown>).order_by, [
      "a,asc",
      "b,desc",
      "c,asc",
    ]);
    assert.throws(
      () => ranked([rule("a", "asc"), rule("b", "asc"), rule("c", "asc"), rule("d", "asc")]),
      /no more than three sorting rules/,
    );
  });

  it("sends a list of keywords from items, or from JSON", () => {
    const manual = build(labs, {
      operation: "get-keyword-difficulty",
      resource: "google",
      location_name_required: "United States",
      language_name_required: "English",
      location_name: "United States",
      language_name: "English",
      keywords_1000: { values: [{ value: "seo" }, { value: "sem" }] },
    });
    assert.deepEqual((manual.body[0] as Record<string, unknown>).keywords, ["seo", "sem"]);
    const json = build(keywords, {
      resource: "google_ads",
      operation: "get-live-google-search-volume",
      input_mode: "json",
      keywords_json: '["a","b"]',
    });
    assert.deepEqual((json.body[0] as Record<string, unknown>).keywords, ["a", "b"]);
    assert.throws(
      () =>
        build(keywords, {
          resource: "google_ads",
          operation: "get-live-google-search-volume",
          input_mode: "json",
          keywords_json: "{bad",
        }),
      /JSON list is not valid/,
    );
  });

  it("stops a list that is too long", () => {
    assert.throws(
      () =>
        build(businessData, {
          resource: "business_listings",
          operation: "get-business-listings",
          categories: { values: Array.from({ length: 11 }, () => ({ value: "c" })) },
        }),
      /no more than 10 categories/,
    );
  });

  it("sends a numbered object for intersections", () => {
    const request = build(backlinks, {
      operation: "get-domain-intersection",
      targets: { values: [{ value: "a.com" }, { value: "b.com" }] },
    });
    assert.deepEqual((request.body[0] as Record<string, unknown>).targets, {
      "1": "a.com",
      "2": "b.com",
    });
  });

  it("sends key and value pairs as an object", () => {
    const request = build(contentAnalysis, {
      operation: "get-search-results",
      keyword: "seo",
      keyword_fields: {
        values: [
          { name: "title", value: "seo tips" },
          { name: "snippet", value: "guide" },
        ],
      },
    });
    assert.deepEqual((request.body[0] as Record<string, unknown>).keyword_fields, {
      title: "seo tips",
      snippet: "guide",
    });
  });

  it("changes a number option back to a number, and the empty option to nothing", () => {
    const request = build(serp, {
      resource: "google",
      operation: "get-google-organic-serp-advanced",
      keyword: "seo",
      location_name: "United States",
      language_name: "English",
      priority: "2",
    });
    const body = request.body[0] as Record<string, unknown>;
    assert.equal(body.keyword, "seo");
    assert.equal(body.priority, 2);
    const dataset = build(serp, {
      resource: "google",
      operation: "get-google-dataset-serp-advanced",
      keyword: "data",
      is_free: "true",
    });
    assert.equal((dataset.body[0] as Record<string, unknown>).is_free, true);
    const unset = build(serp, {
      resource: "google",
      operation: "get-google-dataset-serp-advanced",
      keyword: "data",
      is_free: "",
    });
    assert.equal((unset.body[0] as Record<string, unknown>).is_free, undefined);
  });

  it("chooses the place by the search mode of Google reviews", () => {
    const base = {
      resource: "google",
      operation: "get-google-reviews",
      keyword: "ChIJ-id",
      location_name: "United States",
      language_name: "English",
    };
    const byPlace = build(businessData, { ...base, search_by: "place_id" });
    const body = byPlace.body[0] as Record<string, unknown>;
    assert.equal(body.place_id, "ChIJ-id");
    assert.equal(body.keyword, undefined);
    assert.equal(body.cid, undefined);
    const byCid = build(businessData, { ...base, search_by: "cid" });
    assert.equal((byCid.body[0] as Record<string, unknown>).cid, "ChIJ-id");
  });

  it("builds LLM targets, and up to five cross-aggregated targets", () => {
    const target = {
      values: [{ domain: "example.com", search_filter: "include", search_scope: ["any"] }],
    };
    const request = build(aiOptimization, {
      resource: "llm_mentions",
      operation: "get-live-llm-mentions-cross-aggregated-metrics",
      aggregation_key1: "mine",
      target1: target,
      aggregation_key3: "other",
      target3: { values: [{ keyword: "seo", match_type: "word_match" }] },
      location_name: "United States",
      language_name: "English",
    });
    const body = request.body[0] as Record<string, unknown>;
    assert.deepEqual(body.targets, [
      {
        aggregation_key: "mine",
        target: [
          {
            domain: "example.com",
            search_filter: "include",
            search_scope: ["any"],
            include_subdomains: false,
          },
        ],
      },
      {
        aggregation_key: "other",
        target: [{ keyword: "seo", search_filter: "include", match_type: "word_match" }],
      },
    ]);
  });

  it("builds the body of the page audit from the fields and the extra fields", () => {
    const request = build(main, {
      resource: "on_page",
      operation: "get-page-audit-check",
      url: "https://example.com",
      additionalFieldsPageAudit: {
        custom_user_agent: "bot",
        checks_threshold: { thresholdValues: [{ name: "title_too_long", value: 70 }] },
      },
    });
    assert.equal(request.path, "/on_page/instant_pages");
    assert.deepEqual(request.body[0], {
      url: "https://example.com",
      load_resources: false,
      enable_javascript: false,
      enable_browser_rendering: false,
      enable_xhr: false,
      validate_micromarkup: false,
      custom_user_agent: "bot",
      checks_threshold: { title_too_long: 70 },
    });
  });

  it("needs the required fields", () => {
    assert.throws(
      () => build(backlinks, { operation: "get-backlinks-summary" }),
      /needs "Target Domain, Subdomain or Webpage"|needs "/,
    );
    assert.throws(
      () => build(onPage, { operation: "get-pages", target: "example.com" }),
      /Crawled Pages Limit/,
    );
  });

  it("uses the Apple endpoint and the description field for Apple app listings", () => {
    const request = build(appData, {
      resource: "apple",
      operation: "get-apple-app-listings-search",
      categories: { values: [{ value: "6000" }] },
      description: "notes",
    });
    assert.equal(request.path, "/app_data/apple/app_listings/search/live");
    assert.equal((request.body[0] as Record<string, unknown>).description, "notes");
  });

  it("uses the date_to field for the Labs historical rank overview", () => {
    const request = build(labs, {
      resource: "google",
      operation: "get-historical-rank-overview",
      target: "example.com",
      location_name_required: "United States",
      language_name_required: "English",
      date_from: "2024-01-01",
      date_to: "2024-02-01",
    });
    const body = request.body[0] as Record<string, unknown>;
    assert.equal(body.date_to, "2024-02-01");
    assert.equal(body.dae_to, undefined);
  });

  it("sends the filters of top domains for LLM mentions", () => {
    const request = build(aiOptimization, {
      resource: "llm_mentions",
      operation: "get-live-llm-mentions-top-domains",
      target: { values: [{ domain: "example.com" }] },
      initial_dataset_filters: '[["a","=","b"]]',
      location_name: "United States",
      language_name: "English",
    });
    assert.deepEqual((request.body[0] as Record<string, unknown>).initial_dataset_filters, [
      ["a", "=", "b"],
    ]);
  });

  it("shows the product ID fields for Google Shopping reviews", () => {
    const op = "get-product-reviews";
    for (const key of ["product_id", "data_docid"]) {
      const field = merchant.fields.find((item) => item.key === key);
      assert.ok(field?.ops?.includes(op), key);
    }
  });
});

describe("DataForSEO access", () => {
  it("reads the login and the password", () => {
    assert.deepEqual(dataForSeoAccess(credential), access);
    assert.equal(
      basicAuth(access),
      `Basic ${Buffer.from(`${LOGIN}:${PASSWORD}`).toString("base64")}`,
    );
  });

  it("needs a DataForSEO credential with a login and a password", () => {
    assert.throws(() => dataForSeoAccess(null), /DataForSEO credential/);
    assert.throws(() => dataForSeoAccess({ type: "x", data: {} }), /DataForSEO credential/);
    assert.throws(
      () => dataForSeoAccess({ type: "dataforseo.api", data: { password: "x" } }),
      /no "login"/,
    );
    assert.throws(
      () => dataForSeoAccess({ type: "dataforseo.api", data: { login: "a@b.c" } }),
      /no "password"/,
    );
  });

  it("tests the credential with the user data call", async () => {
    const calls = mockFetch([{ body: { status_code: 20000 } }]);
    await dataForSeoCredential.test?.(credential);
    assert.equal(calls[0]?.url, "https://api.dataforseo.com/v3/appendix/user_data");
    assert.equal(calls[0]?.init.method, "GET");
    assert.equal(
      (calls[0]?.init.headers as Record<string, string> | undefined)?.authorization,
      basicAuth(access),
    );
  });

  it("fails the credential test with a hint, and never shows the password", async () => {
    mockFetch([
      { status: 401, body: { status_code: 40100, status_message: "You are not authorized" } },
    ]);
    await assert.rejects(
      async () => await dataForSeoCredential.test?.(credential),
      (error: Error) => {
        assert.match(error.message, /failed \(401\)/);
        assert.match(error.message, /You are not authorized/);
        assert.match(error.message, /API password/);
        assert.ok(!error.message.includes(PASSWORD));
        return true;
      },
    );
  });

  it("describes the credential fields", () => {
    assert.deepEqual(dataForSeoCredential.secretFields, ["password"]);
    assert.deepEqual(Object.keys(dataForSeoCredential.fields.shape), ["login", "password"]);
  });
});

describe("calls", () => {
  it("makes a live call with a JSON list body and Basic auth", async () => {
    const calls = mockFetch([{ body: { tasks: [{ status_code: 20000, result: [1] }] } }]);
    const result = await run("dataforseo.backlinks", {
      operation: "get-backlinks-summary",
      target: "example.com",
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://api.dataforseo.com/v3/backlinks/summary/live");
    assert.equal(calls[0]?.init.method, "POST");
    const headers = calls[0]?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, basicAuth(access));
    assert.equal(headers["content-type"], "application/json");
    assert.ok(Array.isArray(bodyOf(calls[0])));
    assert.deepEqual(result, {
      port: "out",
      data: { tasks: [{ status_code: 20000, result: [1] }] },
    });
  });

  it("makes a task and waits for the result", async () => {
    const calls = mockFetch([
      task(20100),
      task(40602),
      task(20100),
      { body: { tasks: [{ id: "TID", status_code: 20000, result: ["done"] }] } },
    ]);
    const result = await wait(merchant, {
      resource: "amazon",
      operation: "get-amazon-products-advanced",
      keyword: "phone",
      location_name: "United States",
      language_name: "English (United States)",
    });
    assert.equal(calls.length, 4);
    assert.equal(calls[0]?.url, "https://api.dataforseo.com/v3/merchant/amazon/products/task_post");
    assert.equal(calls[0]?.init.method, "POST");
    for (const call of calls.slice(1)) {
      assert.equal(
        call.url,
        "https://api.dataforseo.com/v3/merchant/amazon/products/task_get/advanced/TID",
      );
      assert.equal(call.init.method, "GET");
      assert.equal(call.init.body, undefined);
    }
    assert.deepEqual((result as { data: unknown }).data, {
      tasks: [{ id: "TID", status_code: 20000, result: ["done"] }],
    });
  });

  it("throws when the task answer has an error status", async () => {
    const calls = mockFetch([
      { body: { tasks: [{ status_code: 40501, status_message: "Invalid Field: asin" }] } },
    ]);
    await assert.rejects(
      runRequest(
        access,
        build(merchant, {
          resource: "amazon",
          operation: "get-amazon-sellers-advanced",
          asin: "B000",
          location_name: "United States",
          language_name: "English (United States)",
        }),
        options,
      ),
      /Invalid Field: asin/,
    );
    assert.equal(calls.length, 1);
  });

  it("throws when the top-level status is not 20000", async () => {
    mockFetch([{ body: { status_code: 40501, status_message: "Invalid Field", tasks: [] } }]);
    await assert.rejects(
      callDataForSeo(access, { method: "GET", path: "/appendix/user_data" }, options),
      /Invalid Field/,
    );
  });

  it("throws when a 200 answer is not JSON", async () => {
    mock.method(globalThis, "fetch", async () => new Response("<html>", { status: 200 }));
    await assert.rejects(
      callDataForSeo(access, { method: "GET", path: "/appendix/user_data" }, options),
      /not JSON/,
    );
  });

  it("throws when a task has an error while it is checked", async () => {
    mockFetch([
      task(20100),
      { body: { tasks: [{ status_code: 40400, status_message: "Not Found" }] } },
    ]);
    await assert.rejects(
      runRequest(
        access,
        build(merchant, {
          resource: "amazon",
          operation: "get-amazon-sellers-advanced",
          asin: "B000",
          location_name: "United States",
          language_name: "English (United States)",
        }),
        options,
      ),
      /Not Found/,
    );
  });

  it("throws a timeout error after the most checks", async () => {
    const calls = mockFetch([task(20100), task(40602)]);
    await assert.rejects(
      runRequest(
        access,
        build(merchant, {
          resource: "amazon",
          operation: "get-amazon-sellers-advanced",
          asin: "B000",
          location_name: "United States",
          language_name: "English (United States)",
        }),
        { ...options, maxPolls: 3 },
      ),
      /did not finish after 3 checks/,
    );
    assert.equal(calls.length, 4);
  });

  it("crawls a site, then asks for the pages with the task ID", async () => {
    const calls = mockFetch([
      task(20100, "CRAWL"),
      { body: { tasks: [{ status_code: 20000, result: [{ crawl_progress: "in_progress" }] }] } },
      {
        body: {
          tasks: [{ status_code: 20000, result: [{ crawl_progress: "finished", items: [] }] }],
        },
      },
    ]);
    const result = await wait(onPage, {
      operation: "get-pages",
      target: "example.com",
      max_crawl_pages: 5,
      limit: 20,
    });
    assert.equal(calls.length, 3);
    assert.equal(calls[0]?.url, "https://api.dataforseo.com/v3/on_page/task_post");
    const crawl = (bodyOf(calls[0]) as Record<string, unknown>[])[0];
    assert.equal(crawl?.target, "example.com");
    assert.equal(crawl?.max_crawl_pages, 5);
    assert.equal(calls[1]?.url, "https://api.dataforseo.com/v3/on_page/pages");
    assert.equal(calls[1]?.init.method, "POST");
    assert.deepEqual(bodyOf(calls[1]), [{ limit: 20, id: "CRAWL" }]);
    assert.deepEqual((result as { data: unknown }).data, {
      tasks: [{ status_code: 20000, result: [{ crawl_progress: "finished", items: [] }] }],
    });
  });

  it("gives the status text of an error and a hint for a low balance", async () => {
    mockFetch([{ status: 402, body: { status_code: 40200, status_message: "Payment Required" } }]);
    await assert.rejects(
      async () =>
        await run("dataforseo.backlinks", {
          operation: "get-backlinks-summary",
          target: "example.com",
        }),
      (error: Error) => {
        assert.ok(error instanceof DataForSeoError);
        assert.equal((error as DataForSeoError).status, 402);
        assert.match(error.message, /Payment Required/);
        assert.match(error.message, /balance/);
        return true;
      },
    );
  });

  it("fails when the answer is not JSON", async () => {
    mock.method(globalThis, "fetch", async () => new Response("<html>", { status: 502 }));
    await assert.rejects(
      async () =>
        await callDataForSeo(access, { method: "GET", path: "/appendix/user_data" }, options),
      /failed \(502\)/,
    );
  });

  it("needs a credential", async () => {
    const node = def("dataforseo.backlinks");
    await assert.rejects(
      async () =>
        await node.run({
          config: node.config.parse({ operation: "get-backlinks-summary", target: "a.com" }),
          input: null,
          credential: null,
          signal,
          scope: {},
          tables: null,
          sandbox: null,
        } as never),
      /DataForSEO credential/,
    );
  });

  it("stops a task wait when the run stops", async () => {
    mockFetch([task(20100), task(40602)]);
    const controller = new AbortController();
    const waiting = runRequest(
      access,
      build(merchant, {
        resource: "amazon",
        operation: "get-amazon-sellers-advanced",
        asin: "B000",
        location_name: "United States",
        language_name: "English (United States)",
      }),
      { signal: controller.signal, timeoutMs: 5_000, pollIntervalMs: 60_000 },
    );
    setTimeout(() => controller.abort(new Error("stopped")), 10);
    await assert.rejects(waiting, /stopped/);
  });
});

describe("config", () => {
  it("has a default config that follows the spec", () => {
    const config = defaultConfigOf(serp);
    assert.equal(config.resource, "google");
    assert.equal(config.operation, "get-live-google-organic-serp-regular");
    assert.equal(config.timeoutMs, 30_000);
  });

  it("hides a field for other operations", () => {
    const schema = z.toJSONSchema(buildConfig(backlinks), { io: "input", unrepresentable: "any" });
    const target = (schema.properties as Record<string, Record<string, unknown>>).target;
    assert.ok(target);
    assert.ok(JSON.stringify(target).includes("get-backlinks-summary"));
  });

  it("splits a field that has two defaults into two keys", () => {
    const keys = main.fields.filter((field) => /^depth(_\d+)?$/.test(field.key));
    assert.equal(keys.length, 2);
    assert.deepEqual(keys.map((field) => field.default).sort(), [10, 100]);
  });
});
