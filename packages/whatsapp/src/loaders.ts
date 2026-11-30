// SPDX-License-Identifier: AGPL-3.0-only
import type { LoadedOption, LoadOptionsContext, LoadOptionsResult } from "@zerodot/node-sdk";
import { callWhatsApp, DEFAULT_VERSION, segment, whatsappAccess } from "./api";

const TIMEOUT_MS = 15_000;

type Page<T> = { data?: T[]; paging?: { next?: string; cursors?: { after?: string } } };

type PhoneNumber = { id?: string; display_phone_number?: string; verified_name?: string };
type Template = { name?: string; language?: string };

const byLabel = (a: LoadedOption, b: LoadedOption) => {
  const left = a.label.toLowerCase();
  const right = b.label.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
};

/** The version of the config, or the default. The config in the editor can be partial. */
const versionOf = (config: Record<string, unknown>): string =>
  typeof config.apiVersion === "string" && /^v\d+\.\d+$/.test(config.apiVersion)
    ? config.apiVersion
    : DEFAULT_VERSION;

/** One page of a list of the business account, with the cursor of the next page. */
async function listOf<T>(
  ctx: LoadOptionsContext,
  edge: string,
  query: Record<string, string>,
): Promise<{ items: T[]; nextCursor: string | null } | null> {
  const access = whatsappAccess(ctx.credential);
  // Without the ID of the business account there is nothing to list.
  if (access.businessAccountId === "") return null;
  const answer = (await callWhatsApp(
    access,
    {
      method: "GET",
      path: `/${segment(access.businessAccountId)}/${edge}`,
      query: ctx.cursor ? { ...query, after: ctx.cursor } : query,
    },
    { signal: ctx.signal, timeoutMs: TIMEOUT_MS, version: versionOf(ctx.config) },
  )) as Page<T>;
  const after = answer.paging?.next ? answer.paging.cursors?.after : undefined;
  return { items: answer.data ?? [], nextCursor: after ?? null };
}

/** The phone numbers of the business account: "number - verified name", sorted by that text. */
export async function getPhoneNumbers(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const page = await listOf<PhoneNumber>(ctx, "phone_numbers", {});
  if (!page) return [];
  const options = page.items
    .filter((item): item is PhoneNumber & { id: string } => typeof item.id === "string")
    .map((item) => ({
      label: `${item.display_phone_number ?? ""} - ${item.verified_name ?? ""}`,
      value: item.id,
    }))
    .sort(byLabel);
  return { options, nextCursor: page.nextCursor };
}

/** The templates of the business account: "name - language", with the value `name|language`. */
export async function getTemplates(ctx: LoadOptionsContext): Promise<LoadOptionsResult> {
  const page = await listOf<Template>(ctx, "message_templates", { fields: "name,language" });
  if (!page) return [];
  const options = page.items
    .filter(
      (item): item is { name: string; language: string } =>
        typeof item.name === "string" && typeof item.language === "string",
    )
    .map(({ name, language }) => ({ label: `${name} - ${language}`, value: `${name}|${language}` }))
    .sort(byLabel);
  return { options, nextCursor: page.nextCursor };
}
