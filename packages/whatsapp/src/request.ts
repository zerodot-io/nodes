// SPDX-License-Identifier: AGPL-3.0-only
import { segment, type WhatsAppRequest } from "./api";
import type { WhatsAppConfig } from "./config";

type Body = Record<string, unknown>;

const need = (value: string | undefined, name: string, label: string): string => {
  if (value === undefined || value.trim() === "") {
    throw new Error(`WhatsApp ${label} needs "${name}"`);
  }
  return value.trim();
};

/** The phone number without the characters + - ( ). */
export const sanitizePhoneNumber = (phoneNumber: string): string =>
  phoneNumber.replace(/[-()+]/g, "");

/** A file that the node uploaded to WhatsApp before it sent the message. */
export type UploadedMedia = { id: string; fileName: string };

type Components = NonNullable<WhatsAppConfig["components"]>["component"];
type Component = NonNullable<Components>[number];
type TextLike = {
  type?: string;
  text?: string;
  code?: string;
  amount_1000?: number;
  date_time?: string;
  fallback_value?: string;
  imageLink?: string;
};

/** One text, currency, date, or image parameter of a template. */
function parameterOf(parameter: TextLike): Body | undefined {
  if (parameter.type === "text") return { type: "text", text: parameter.text ?? "" };
  if (parameter.type === "currency") {
    return {
      type: "currency",
      currency: {
        code: parameter.code,
        fallback_value: parameter.fallback_value,
        amount_1000: (parameter.amount_1000 ?? 0) * 1000,
      },
    };
  }
  if (parameter.type === "date_time") {
    return { type: "date_time", date_time: { fallback_value: parameter.date_time } };
  }
  if (parameter.type === "image") return { type: "image", image: { link: parameter.imageLink } };
  return undefined;
}

const parametersOf = (list: TextLike[] | undefined): Body[] =>
  (list ?? []).map(parameterOf).filter((item): item is Body => item !== undefined);

/** The `components` of a template message. */
export function templateComponents(list: Components | undefined): Body[] {
  return (list ?? []).map((component: Component): Body => {
    const type = component.type ?? "body";
    if (type === "button") {
      return {
        type,
        index: String(component.index ?? 0),
        sub_type: component.sub_type ?? "quick_reply",
        parameters: [component.buttonParameters?.parameter ?? {}],
      };
    }
    if (type === "header") {
      return { type, parameters: parametersOf(component.headerParameters?.parameter) };
    }
    return { type, parameters: parametersOf(component.bodyParameters?.parameter) };
  });
}

/** The `contacts` of a contacts message: one contact with a name and the extra fields. */
function contactOf(c: WhatsAppConfig): Body {
  const name = c.name?.data;
  if (!name?.formatted_name?.trim()) {
    throw new Error('WhatsApp message.send of contacts needs the "formatted_name" of the name');
  }
  const extra = c.additionalFields;
  const contact: Body = { name: { ...name } };
  if (extra.addresses?.address?.length) contact.addresses = extra.addresses.address;
  if (extra.birthday) contact.birthday = extra.birthday;
  if (extra.emails?.data?.length) contact.emails = extra.emails.data;
  if (extra.organization?.data && Object.keys(extra.organization.data).length > 0) {
    contact.org = extra.organization.data;
  }
  if (extra.phones?.data?.length) {
    contact.phones = extra.phones.data.map(({ whatsapp_user_id, ...phone }) => ({
      ...phone,
      ...(whatsapp_user_id ? { wa_id: whatsapp_user_id } : {}),
    }));
  }
  if (extra.urls?.url?.length) contact.urls = extra.urls.url;
  return contact;
}

/** The file object of an image, video, audio, or document message. */
function mediaOf(c: WhatsAppConfig, uploaded: UploadedMedia | undefined): Body {
  const label = "message.send";
  const file: Body = {};
  if (c.mediaPath === "useMediaId") {
    file.id = need(c.mediaId, "mediaId", label);
    if (c.messageType === "document") file.filename = need(c.mediaFilename, "mediaFilename", label);
  } else if (c.mediaPath === "useBinaryData") {
    if (!uploaded) throw new Error("The file must be uploaded before the message is sent");
    file.id = uploaded.id;
    if (c.messageType === "document") file.filename = uploaded.fileName;
  } else {
    file.link = need(c.mediaLink, "mediaLink", label);
  }
  const extra = c.additionalFields;
  if (c.messageType === "document" && extra.mediaFilename) file.filename = extra.mediaFilename;
  if (extra.mediaCaption) file.caption = extra.mediaCaption;
  return file;
}

/** The call for `message.send`. A file from binary data must be uploaded first. */
export function buildSend(c: WhatsAppConfig, uploaded?: UploadedMedia): WhatsAppRequest {
  const label = "message.send";
  const type = c.messageType;
  const body: Body = {
    messaging_product: "whatsapp",
    to: sanitizePhoneNumber(need(c.recipientPhoneNumber, "recipientPhoneNumber", label)),
    type,
  };
  if (type === "text") {
    const text: Body = { body: need(c.textBody, "textBody", label) };
    if (c.additionalFields.previewUrl !== undefined)
      text.preview_url = c.additionalFields.previewUrl;
    body.text = text;
  } else if (type === "location") {
    if (c.latitude === undefined || c.longitude === undefined) {
      throw new Error(`WhatsApp ${label} of location needs "latitude" and "longitude"`);
    }
    const location: Body = { longitude: c.longitude, latitude: c.latitude };
    const extra = c.additionalFields.nameAndAddress;
    if (extra?.name) location.name = extra.name;
    if (extra?.address) location.address = extra.address;
    body.location = location;
  } else if (type === "contacts") {
    body.contacts = [contactOf(c)];
  } else {
    body[type] = mediaOf(c, uploaded);
  }
  return {
    method: "POST",
    path: `/${segment(need(c.phoneNumberId, "phoneNumberId", label))}/messages`,
    body,
  };
}

/** The call for `message.sendTemplate`. The template is `name|language`. */
export function buildSendTemplate(c: WhatsAppConfig): WhatsAppRequest {
  const label = "message.sendTemplate";
  const [name, language] = need(c.template, "template", label).split("|");
  if (!name || !language) {
    throw new Error(`WhatsApp ${label} needs a template in the format "name|language"`);
  }
  const template: Body = { name, language: { code: language } };
  const components = c.components?.component;
  if (components?.length) template.components = templateComponents(components);
  return {
    method: "POST",
    path: `/${segment(need(c.phoneNumberId, "phoneNumberId", label))}/messages`,
    body: {
      messaging_product: "whatsapp",
      to: sanitizePhoneNumber(need(c.recipientPhoneNumber, "recipientPhoneNumber", label)),
      type: "template",
      template,
    },
  };
}

/** The call that uploads a file. The form is made apart, from the binary data. */
export function buildMediaUpload(c: WhatsAppConfig): WhatsAppRequest {
  return {
    method: "POST",
    path: `/${segment(need(c.phoneNumberId, "phoneNumberId", "media.mediaUpload"))}/media`,
  };
}

/** The call that gets the URL and the details of a file. */
export function buildMediaUrlGet(c: WhatsAppConfig): WhatsAppRequest {
  return {
    method: "GET",
    path: `/${segment(need(c.mediaGetId, "mediaGetId", "media.mediaUrlGet"))}`,
  };
}

/** The call that deletes a file. */
export function buildMediaDelete(c: WhatsAppConfig): WhatsAppRequest {
  return {
    method: "DELETE",
    path: `/${segment(need(c.mediaDeleteId, "mediaDeleteId", "media.mediaDelete"))}`,
  };
}

/** The call of an operation that needs no upload. */
export function buildRequest(c: WhatsAppConfig, uploaded?: UploadedMedia): WhatsAppRequest {
  switch (c.operation) {
    case "send":
      return buildSend(c, uploaded);
    case "sendTemplate":
      return buildSendTemplate(c);
    case "mediaUpload":
      return buildMediaUpload(c);
    case "mediaUrlGet":
      return buildMediaUrlGet(c);
    case "mediaDelete":
      return buildMediaDelete(c);
    default:
      throw new Error(`Unknown WhatsApp operation "${c.resource}.${c.operation}"`);
  }
}
