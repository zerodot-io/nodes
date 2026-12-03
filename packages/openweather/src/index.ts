// SPDX-License-Identifier: AGPL-3.0-only
import type { CredentialTypeDefinition, NodeDefinition } from "@zerodot/node-sdk";
import { openWeatherCredential } from "./credential";
import openWeather from "./node";

export const nodes: NodeDefinition[] = [openWeather];
export const credentialTypes: CredentialTypeDefinition[] = [openWeatherCredential];
