// SPDX-License-Identifier: AGPL-3.0-only
import type { SalesforceRequest } from "./api";
import { DEFAULT_API_VERSION } from "./api";
import type { SalesforceConfig } from "./config";

const OBJECT_NAME: Record<string, string> = {
  account: "Account",
  contact: "Contact",
  lead: "Lead",
  opportunity: "Opportunity",
};

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Salesforce ${operation} needs "${name}"`);
  return trimmed;
};

/** Encode a value used as a single path segment. */
const seg = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const SAFE_OBJECT_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:__[A-Za-z0-9_]+)?$/;

function objectName(config: SalesforceConfig): string {
  if (config.resource === "sobject") {
    const name = need(config.sObjectName, "sObjectName", `${config.resource}.${config.operation}`);
    if (!SAFE_OBJECT_NAME.test(name)) {
      throw new Error(`Salesforce sObject name "${name}" is not valid`);
    }
    return name;
  }
  return OBJECT_NAME[config.resource] ?? need(undefined, "sObjectName", config.resource);
}

function defaultSoql(name: string): string {
  return `SELECT Id, Name, CreatedDate, LastModifiedDate FROM ${name} ORDER BY LastModifiedDate DESC`;
}

/** The Salesforce REST API request for one operation, without the network. */
export function buildRequest(config: SalesforceConfig): SalesforceRequest {
  const op = `${config.resource}.${config.operation}`;
  const version = config.apiVersion?.trim() || DEFAULT_API_VERSION;
  const base = `/services/data/v${version}`;

  if (config.resource === "query") {
    if (config.operation === "execute") {
      return {
        method: "GET",
        path: `${base}/query`,
        query: { q: need(config.soql, "soql", op) },
        action: "run the query",
      };
    }
    throw new Error(`Unknown Salesforce operation "${op}"`);
  }

  const name = objectName(config);

  if (config.operation === "create") {
    return {
      method: "POST",
      path: `${base}/sobjects/${seg(name, "sObjectName", op)}`,
      body: config.fields ?? {},
      action: `create the ${name} record`,
    };
  }

  if (config.operation === "get") {
    return {
      method: "GET",
      path: `${base}/sobjects/${seg(name, "sObjectName", op)}/${seg(config.recordId, "recordId", op)}`,
      action: `get the ${name} record`,
    };
  }

  if (config.operation === "update") {
    return {
      method: "PATCH",
      path: `${base}/sobjects/${seg(name, "sObjectName", op)}/${seg(config.recordId, "recordId", op)}`,
      body: config.fields ?? {},
      action: `update the ${name} record`,
    };
  }

  if (config.operation === "delete") {
    return {
      method: "DELETE",
      path: `${base}/sobjects/${seg(name, "sObjectName", op)}/${seg(config.recordId, "recordId", op)}`,
      action: `delete the ${name} record`,
    };
  }

  if (config.operation === "getMany") {
    const soql = config.soql?.trim() || defaultSoql(name);
    return {
      method: "GET",
      path: `${base}/query`,
      query: { q: soql },
      action: `list ${name} records`,
    };
  }

  throw new Error(`Unknown Salesforce operation "${op}"`);
}
