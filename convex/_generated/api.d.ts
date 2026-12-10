/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actions from "../actions.js";
import type * as activity from "../activity.js";
import type * as analyst from "../analyst.js";
import type * as appConfig from "../appConfig.js";
import type * as approvalKey from "../approvalKey.js";
import type * as approvals from "../approvals.js";
import type * as approvalsLib from "../approvalsLib.js";
import type * as assessQueue from "../assessQueue.js";
import type * as assessmentRationale from "../assessmentRationale.js";
import type * as assessmentReminders from "../assessmentReminders.js";
import type * as assessmentWorkload from "../assessmentWorkload.js";
import type * as assessmentWorksheet from "../assessmentWorksheet.js";
import type * as assessments from "../assessments.js";
import type * as assessorNames from "../assessorNames.js";
import type * as auth from "../auth.js";
import type * as authz from "../authz.js";
import type * as automatedEmails from "../automatedEmails.js";
import type * as automations from "../automations.js";
import type * as benchmarksEngine from "../benchmarksEngine.js";
import type * as biDashboards from "../biDashboards.js";
import type * as broadcast from "../broadcast.js";
import type * as calendarInvite from "../calendarInvite.js";
import type * as capitalCalls from "../capitalCalls.js";
import type * as commitments from "../commitments.js";
import type * as contacts from "../contacts.js";
import type * as crons from "../crons.js";
import type * as dataCollection from "../dataCollection.js";
import type * as decisions from "../decisions.js";
import type * as developer from "../developer.js";
import type * as diligence from "../diligence.js";
import type * as docChunker from "../docChunker.js";
import type * as docsAsk from "../docsAsk.js";
import type * as documentAccess from "../documentAccess.js";
import type * as documentAccessMember from "../documentAccessMember.js";
import type * as documents from "../documents.js";
import type * as emailHistory from "../emailHistory.js";
import type * as emailIngest from "../emailIngest.js";
import type * as emailProvider from "../emailProvider.js";
import type * as emailTemplate from "../emailTemplate.js";
import type * as engagements from "../engagements.js";
import type * as engine from "../engine.js";
import type * as events from "../events.js";
import type * as fieldDefs from "../fieldDefs.js";
import type * as fileRepo from "../fileRepo.js";
import type * as fileText from "../fileText.js";
import type * as firecrawl from "../firecrawl.js";
import type * as fundMath from "../fundMath.js";
import type * as fundraising from "../fundraising.js";
import type * as funds from "../funds.js";
import type * as houseTemplates from "../houseTemplates.js";
import type * as houseTemplatesLib from "../houseTemplatesLib.js";
import type * as http from "../http.js";
import type * as icMemos from "../icMemos.js";
import type * as ics from "../ics.js";
import type * as infoRoom from "../infoRoom.js";
import type * as initiativeFiles from "../initiativeFiles.js";
import type * as initiativeFilesLib from "../initiativeFilesLib.js";
import type * as integrations from "../integrations.js";
import type * as interactions from "../interactions.js";
import type * as investors from "../investors.js";
import type * as lib_crud from "../lib_crud.js";
import type * as lpProfiles from "../lpProfiles.js";
import type * as lpReporting from "../lpReporting.js";
import type * as lpReports from "../lpReports.js";
import type * as lpReportsLib from "../lpReportsLib.js";
import type * as metricValues from "../metricValues.js";
import type * as metricsLib from "../metricsLib.js";
import type * as mondayPush from "../mondayPush.js";
import type * as mondaySubmission from "../mondaySubmission.js";
import type * as mondaySync from "../mondaySync.js";
import type * as notifications from "../notifications.js";
import type * as organizations from "../organizations.js";
import type * as permissionCatalog from "../permissionCatalog.js";
import type * as portfolio from "../portfolio.js";
import type * as projectTasks from "../projectTasks.js";
import type * as r2 from "../r2.js";
import type * as reportAi from "../reportAi.js";
import type * as reportPacks from "../reportPacks.js";
import type * as reportPacksLib from "../reportPacksLib.js";
import type * as reportSend from "../reportSend.js";
import type * as reportSendLib from "../reportSendLib.js";
import type * as reportingCalendar from "../reportingCalendar.js";
import type * as reportingCalendarLib from "../reportingCalendarLib.js";
import type * as reportingNotify from "../reportingNotify.js";
import type * as reportsData from "../reportsData.js";
import type * as research from "../research.js";
import type * as riskWorkspace from "../riskWorkspace.js";
import type * as scouter from "../scouter.js";
import type * as search from "../search.js";
import type * as seed from "../seed.js";
import type * as seedOps from "../seedOps.js";
import type * as services from "../services.js";
import type * as setupCode from "../setupCode.js";
import type * as signupCheck from "../signupCheck.js";
import type * as sourceSnapshot from "../sourceSnapshot.js";
import type * as stagePosition from "../stagePosition.js";
import type * as uploadedFiles from "../uploadedFiles.js";
import type * as userInvites from "../userInvites.js";
import type * as userProfiles from "../userProfiles.js";
import type * as userRoles from "../userRoles.js";
import type * as webResearch from "../webResearch.js";
import type * as webScraping from "../webScraping.js";
import type * as workload from "../workload.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  actions: typeof actions;
  activity: typeof activity;
  analyst: typeof analyst;
  appConfig: typeof appConfig;
  approvalKey: typeof approvalKey;
  approvals: typeof approvals;
  approvalsLib: typeof approvalsLib;
  assessQueue: typeof assessQueue;
  assessmentRationale: typeof assessmentRationale;
  assessmentReminders: typeof assessmentReminders;
  assessmentWorkload: typeof assessmentWorkload;
  assessmentWorksheet: typeof assessmentWorksheet;
  assessments: typeof assessments;
  assessorNames: typeof assessorNames;
  auth: typeof auth;
  authz: typeof authz;
  automatedEmails: typeof automatedEmails;
  automations: typeof automations;
  benchmarksEngine: typeof benchmarksEngine;
  biDashboards: typeof biDashboards;
  broadcast: typeof broadcast;
  calendarInvite: typeof calendarInvite;
  capitalCalls: typeof capitalCalls;
  commitments: typeof commitments;
  contacts: typeof contacts;
  crons: typeof crons;
  dataCollection: typeof dataCollection;
  decisions: typeof decisions;
  developer: typeof developer;
  diligence: typeof diligence;
  docChunker: typeof docChunker;
  docsAsk: typeof docsAsk;
  documentAccess: typeof documentAccess;
  documentAccessMember: typeof documentAccessMember;
  documents: typeof documents;
  emailHistory: typeof emailHistory;
  emailIngest: typeof emailIngest;
  emailProvider: typeof emailProvider;
  emailTemplate: typeof emailTemplate;
  engagements: typeof engagements;
  engine: typeof engine;
  events: typeof events;
  fieldDefs: typeof fieldDefs;
  fileRepo: typeof fileRepo;
  fileText: typeof fileText;
  firecrawl: typeof firecrawl;
  fundMath: typeof fundMath;
  fundraising: typeof fundraising;
  funds: typeof funds;
  houseTemplates: typeof houseTemplates;
  houseTemplatesLib: typeof houseTemplatesLib;
  http: typeof http;
  icMemos: typeof icMemos;
  ics: typeof ics;
  infoRoom: typeof infoRoom;
  initiativeFiles: typeof initiativeFiles;
  initiativeFilesLib: typeof initiativeFilesLib;
  integrations: typeof integrations;
  interactions: typeof interactions;
  investors: typeof investors;
  lib_crud: typeof lib_crud;
  lpProfiles: typeof lpProfiles;
  lpReporting: typeof lpReporting;
  lpReports: typeof lpReports;
  lpReportsLib: typeof lpReportsLib;
  metricValues: typeof metricValues;
  metricsLib: typeof metricsLib;
  mondayPush: typeof mondayPush;
  mondaySubmission: typeof mondaySubmission;
  mondaySync: typeof mondaySync;
  notifications: typeof notifications;
  organizations: typeof organizations;
  permissionCatalog: typeof permissionCatalog;
  portfolio: typeof portfolio;
  projectTasks: typeof projectTasks;
  r2: typeof r2;
  reportAi: typeof reportAi;
  reportPacks: typeof reportPacks;
  reportPacksLib: typeof reportPacksLib;
  reportSend: typeof reportSend;
  reportSendLib: typeof reportSendLib;
  reportingCalendar: typeof reportingCalendar;
  reportingCalendarLib: typeof reportingCalendarLib;
  reportingNotify: typeof reportingNotify;
  reportsData: typeof reportsData;
  research: typeof research;
  riskWorkspace: typeof riskWorkspace;
  scouter: typeof scouter;
  search: typeof search;
  seed: typeof seed;
  seedOps: typeof seedOps;
  services: typeof services;
  setupCode: typeof setupCode;
  signupCheck: typeof signupCheck;
  sourceSnapshot: typeof sourceSnapshot;
  stagePosition: typeof stagePosition;
  uploadedFiles: typeof uploadedFiles;
  userInvites: typeof userInvites;
  userProfiles: typeof userProfiles;
  userRoles: typeof userRoles;
  webResearch: typeof webResearch;
  webScraping: typeof webScraping;
  workload: typeof workload;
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
