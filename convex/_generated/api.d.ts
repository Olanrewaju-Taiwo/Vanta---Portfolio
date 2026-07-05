/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as appConfig from "../appConfig.js";
import type * as assessQueue from "../assessQueue.js";
import type * as assessments from "../assessments.js";
import type * as auth from "../auth.js";
import type * as authz from "../authz.js";
import type * as http from "../http.js";
import type * as integrations from "../integrations.js";
import type * as portfolio from "../portfolio.js";
import type * as userRoles from "../userRoles.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  appConfig: typeof appConfig;
  assessQueue: typeof assessQueue;
  assessments: typeof assessments;
  auth: typeof auth;
  authz: typeof authz;
  http: typeof http;
  integrations: typeof integrations;
  portfolio: typeof portfolio;
  userRoles: typeof userRoles;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
