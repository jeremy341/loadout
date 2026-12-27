// The OpenAPI 3.1 document for /api/v1, written by hand here and served as YAML at /api/v1/openapi.yaml (and shown at /api/v1/docs).
// Every route file under app/api/v1 has one path entry. openapi.test.ts checks that, and that every operation documents its
// security and a 429. The API is read only: there are no write operations in this document, by design.
//
// API:
//   OPENAPI_DOCUMENT    the document as a plain object
//   OPENAPI_YAML        the same document serialized as YAML (stringify is deterministic for one build)
//   API_LIMITS          the rate limits as text for the docs page, taken from RATE_LIMIT_PRESETS so they cannot drift
import { stringify } from "yaml";
import { API_SCOPES } from "../api-keys";
import { LEADERBOARD_SIZE } from "../stats";
import { TRACKS } from "../progress";
import { RATE_LIMIT_PRESETS } from "../rate-limit-db";
import { BUILDER_SEARCH_MAX, DEFAULT_LIMIT, MAX_LIMIT, PROJECT_SEARCH_MAX } from "./query";

const minutes = (ms: number) => Math.round(ms / 60_000);

// The leaderboard size in the text; the route serves the same LEADERBOARD_SIZE from stats.ts.
const LEADERBOARD_ROWS = LEADERBOARD_SIZE;

export const API_LIMITS = {
  keyPerMinute: RATE_LIMIT_PRESETS.API_KEY_MINUTE.limit,
  keyPerDay: RATE_LIMIT_PRESETS.API_KEY_DAY.limit,
  ipPerMinute: RATE_LIMIT_PRESETS.API_IP_MINUTE.limit,
  ipUnknownPerMinute: RATE_LIMIT_PRESETS.API_IP_UNKNOWN_MINUTE.limit,
  ipWindowMinutes: minutes(RATE_LIMIT_PRESETS.API_IP_MINUTE.windowMs),
  exportPerDay: RATE_LIMIT_PRESETS.EXPORT_DAY.limit,
  defaultLimit: DEFAULT_LIMIT,
  maxLimit: MAX_LIMIT,
} as const;

type Param = { name: string; in: "query" | "path"; required?: boolean; description: string; schema: Record<string, unknown> };

const LIMIT_PARAM: Param = {
  name: "limit",
  in: "query",
  description: `How many items to return. Default ${DEFAULT_LIMIT}, at most ${MAX_LIMIT}.`,
  schema: { type: "integer", minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT },
};

const CURSOR_PARAM: Param = {
  name: "cursor",
  in: "query",
  description: "The nextCursor from the previous page. Leave out for the first page.",
  schema: { type: "string" },
};

const PROJECT_QUERY_PARAM: Param = {
  name: "q",
  in: "query",
  description: `Search words, up to ${PROJECT_SEARCH_MAX} characters.`,
  schema: { type: "string", maxLength: PROJECT_SEARCH_MAX },
};

const BUILDER_QUERY_PARAM: Param = {
  name: "q",
  in: "query",
  description: `Part of a handle, up to ${BUILDER_SEARCH_MAX} characters.`,
  schema: { type: "string", maxLength: BUILDER_SEARCH_MAX },
};

const DAY = (name: string, description: string): Param => ({ name, in: "query", description, schema: { type: "string", format: "date", example: "2026-11-01" } });

const ERROR_RESPONSES = {
  "400": { $ref: "#/components/responses/BadRequest" },
  "401": { $ref: "#/components/responses/Unauthorized" },
  "403": { $ref: "#/components/responses/Forbidden" },
  "404": { $ref: "#/components/responses/NotFound" },
  "429": { $ref: "#/components/responses/RateLimited" },
  "500": { $ref: "#/components/responses/InternalServerError" },
};

const REQUEST_ID_HEADER = { "X-Request-Id": { description: "Request id for support and logs.", schema: { type: "string" } } };
const RATE_LIMIT_HEADERS = {
  "X-RateLimit-Limit": { schema: { type: "integer" } },
  "X-RateLimit-Remaining": { schema: { type: "integer" } },
  "X-RateLimit-Reset": { description: "Seconds until the current window resets.", schema: { type: "integer" } },
};

type OperationInput = {
  operationId: string;
  summary: string;
  description: string;
  tag: string;
  scope?: (typeof API_SCOPES)[number];
  anonymous?: boolean;
  params?: Param[];
  responseDescription: string;
  responseSchema: Record<string, unknown>;
  responseContentType?: string;
  badRequest?: boolean;
  notFound?: boolean;
};

function operation(input: OperationInput) {
  const responses: Record<string, unknown> = {
    "200": {
      description: input.responseDescription,
      headers: { ...REQUEST_ID_HEADER, ...RATE_LIMIT_HEADERS },
      content: { [input.responseContentType ?? "application/json"]: { schema: input.responseSchema } },
    },
    "429": ERROR_RESPONSES["429"],
    "500": ERROR_RESPONSES["500"],
  };
  if (input.badRequest) responses["400"] = ERROR_RESPONSES["400"];
  if (input.notFound) responses["404"] = ERROR_RESPONSES["404"];
  // Anonymous routes still reject a supplied invalid bearer key or a key owned by a disabled account.
  responses["401"] = ERROR_RESPONSES["401"];
  responses["403"] = ERROR_RESPONSES["403"];
  return {
    operationId: input.operationId,
    summary: input.summary,
    description: input.description,
    tags: [input.tag],
    // Anonymous routes accept no key at all (the empty requirement); a bearer key is accepted too.
    security: input.anonymous ? [{}, { bearerAuth: [] }] : [{ bearerAuth: [] }],
    parameters: input.params ?? [],
    responses,
    ...(input.scope ? { "x-required-scope": input.scope } : {}),
  };
}

const PAGE_OF = (item: string) => ({
  type: "object",
  required: ["items", "nextCursor"],
  properties: {
    items: { type: "array", items: { $ref: `#/components/schemas/${item}` } },
    nextCursor: { type: ["string", "null"] },
  },
});

const STRING = { type: "string" };
const DATE = { type: "string", format: "date" };
const DATE_TIME = { type: "string", format: "date-time" };
const NULLABLE_STRING = { type: ["string", "null"] };
const NULLABLE_DATE_TIME = { type: ["string", "null"], format: "date-time" };
const NULLABLE_INTEGER = { type: ["integer", "null"] };
const INTEGER = { type: "integer" };
const NUMBER = { type: "number" };
const OBJECT = (properties: Record<string, unknown>) => ({ type: "object", required: Object.keys(properties), properties });
const ARRAY = (items: Record<string, unknown>) => ({ type: "array", items });

const BUILDER_SUMMARY_PROPERTIES = {
  handle: STRING,
  bio: NULLABLE_STRING,
  joinedAt: DATE_TIME,
};

const SNAPSHOT = (kind: string, data: Record<string, unknown>) => ({
  type: "object",
  required: ["day", "kind", "data"],
  properties: { day: { ...DATE, type: ["string", "null"] }, kind: { type: "string", const: kind }, data: { oneOf: [data, { type: "null" }] } },
});

const OVERVIEW_DATA = {
  type: "object",
  required: ["totalBuilders", "activeBuilders", "hoursLogged", "projectsShipped"],
  properties: {
    totalBuilders: INTEGER,
    activeBuilders: INTEGER,
    hoursLogged: NUMBER,
    projectsShipped: INTEGER,
  },
};

const TRACKS_DATA = {
  type: "array",
  items: {
    type: "object",
    required: ["track", "hours", "builders"],
    properties: { track: { type: "string", enum: [...TRACKS] }, hours: NUMBER, builders: INTEGER },
  },
};

const EXPORT_ARRAY_SCHEMAS: Record<string, Record<string, unknown>> = {
  projects: ARRAY(OBJECT({
    id: STRING, title: STRING, description: NULLABLE_STRING, capabilityStatement: NULLABLE_STRING, openSourceLicense: NULLABLE_STRING,
    aiUseCategories: ARRAY(STRING), aiEstimatedPercent: NULLABLE_INTEGER,
    aiGeneratedDescription: NULLABLE_STRING, track: NULLABLE_STRING, status: STRING, isUpdate: { type: "boolean" },
    approvedMinutes: INTEGER, changeNote: NULLABLE_STRING, repoUrl: NULLABLE_STRING, demoUrl: NULLABLE_STRING,
    createdAt: DATE_TIME, submittedAt: NULLABLE_DATE_TIME, firstShippedAt: NULLABLE_DATE_TIME,
    archivedAt: NULLABLE_DATE_TIME, rejectedAt: NULLABLE_DATE_TIME, rejectReason: NULLABLE_STRING, revertedAt: NULLABLE_DATE_TIME,
    expeditions: ARRAY(OBJECT({ expeditionId: STRING, equippedAt: DATE_TIME, unequippedAt: NULLABLE_DATE_TIME })),
  })),
  journal: ARRAY(OBJECT({
    id: STRING, projectId: STRING, title: STRING, body: STRING, hours: NUMBER, status: STRING, keptMinutes: NULLABLE_INTEGER,
    reviewReason: NULLABLE_STRING, createdAt: DATE_TIME, updatedAt: DATE_TIME, editedAt: NULLABLE_DATE_TIME,
    media: ARRAY(OBJECT({ kind: STRING, alt: NULLABLE_STRING, width: NULLABLE_INTEGER, height: NULLABLE_INTEGER, byteSize: INTEGER, createdAt: DATE_TIME, deletedAt: NULLABLE_DATE_TIME })),
  })),
  hours: ARRAY(OBJECT({ project: STRING, day: DATE, seconds: INTEGER, source: STRING })),
  ledger: ARRAY(OBJECT({ id: STRING, amountOre: INTEGER, status: STRING, kind: STRING, reason: STRING, projectId: NULLABLE_STRING, createdAt: DATE_TIME, confirmedAt: NULLABLE_DATE_TIME })),
  orders: ARRAY(OBJECT({
    number: INTEGER, status: STRING, totalOre: INTEGER, region: STRING, createdAt: DATE_TIME, updatedAt: DATE_TIME,
    lines: ARRAY(OBJECT({ itemId: STRING, option: NULLABLE_STRING, quantity: INTEGER, unitOre: INTEGER })),
    events: ARRAY(OBJECT({ status: STRING, at: DATE_TIME })), shippingAddress: NULLABLE_STRING,
  })),
  customOrders: ARRAY(OBJECT({
    itemName: STRING, supplierUrl: NULLABLE_STRING, specifications: STRING, technicalUse: STRING, projectUrl: NULLABLE_STRING,
    country: STRING, status: STRING, createdAt: DATE_TIME, updatedAt: DATE_TIME,
    quotes: ARRAY(OBJECT({
      version: INTEGER, exactItem: STRING, baseOre: INTEGER, tracks: ARRAY(STRING), discountPercent: INTEGER,
      priceWithoutRequisitionOre: INTEGER, requisitionEligible: { type: "boolean" }, priceWithRequisitionOre: NULLABLE_INTEGER,
      discountNote: NULLABLE_STRING, requisitionNote: NULLABLE_STRING, deliveryTerms: NULLABLE_STRING, createdAt: DATE_TIME,
    })),
    events: ARRAY(OBJECT({ fromStatus: STRING, toStatus: STRING, actorType: STRING, note: NULLABLE_STRING, quoteVersion: NULLABLE_INTEGER, createdAt: DATE_TIME })),
    acceptance: { oneOf: [OBJECT({ quoteId: STRING, totalOre: INTEGER, requisitionTrack: NULLABLE_STRING, acceptedAt: DATE_TIME }), { type: "null" }] },
  })),
  notifications: ARRAY(OBJECT({ kind: STRING, title: STRING, body: NULLABLE_STRING, href: NULLABLE_STRING, readAt: NULLABLE_DATE_TIME, createdAt: DATE_TIME })),
  notificationPreferences: ARRAY(OBJECT({ kind: STRING, enabled: { type: "boolean" } })),
  following: ARRAY(OBJECT({ handle: NULLABLE_STRING, since: DATE_TIME })),
  followers: ARRAY(OBJECT({ handle: NULLABLE_STRING, since: DATE_TIME })),
  blocks: ARRAY(OBJECT({ handle: NULLABLE_STRING, since: DATE_TIME })),
  bookmarks: ARRAY(OBJECT({ projectId: STRING, createdAt: DATE_TIME })),
  kudos: ARRAY(OBJECT({ projectId: STRING, createdAt: DATE_TIME })),
  apiKeys: ARRAY(OBJECT({ id: STRING, name: STRING, prefix: STRING, scopes: ARRAY(STRING), createdAt: DATE_TIME, lastUsedAt: NULLABLE_DATE_TIME, expiresAt: NULLABLE_DATE_TIME, revokedAt: NULLABLE_DATE_TIME })),
  mcpTokens: ARRAY(OBJECT({ label: STRING, prefix: STRING, createdAt: DATE_TIME, expiresAt: DATE_TIME, lastUsedAt: NULLABLE_DATE_TIME, revokedAt: NULLABLE_DATE_TIME })),
  reportsFiled: ARRAY(OBJECT({ targetType: STRING, targetId: STRING, reason: STRING, detail: STRING, anonymous: { type: "boolean" }, status: STRING, createdAt: DATE_TIME, resolvedAt: NULLABLE_DATE_TIME })),
  collaborations: ARRAY(OBJECT({ projectId: STRING, status: STRING, createdAt: DATE_TIME })),
  collaboratorInvitations: ARRAY(OBJECT({ projectTitle: STRING, collaboratorHandle: NULLABLE_STRING, status: STRING, createdAt: DATE_TIME })),
  ideas: ARRAY(OBJECT({ title: STRING, body: STRING, status: STRING, createdAt: DATE_TIME })),
  referrals: ARRAY(OBJECT({ createdAt: DATE_TIME, qualifiedAt: NULLABLE_DATE_TIME })),
  referralsReceived: ARRAY(OBJECT({ createdAt: DATE_TIME, qualifiedAt: NULLABLE_DATE_TIME, otherHandle: NULLABLE_STRING })),
  formSubmissions: ARRAY(OBJECT({ formKey: STRING, answers: { type: "object", additionalProperties: STRING }, status: { type: "string", enum: ["pending", "accepted", "rejected"] }, submittedAt: DATE_TIME, formName: STRING })),
  pollVotes: ARRAY(OBJECT({ pollId: STRING, question: STRING, options: ARRAY(STRING), option: STRING, votedAt: DATE_TIME })),
  eventRsvps: ARRAY(OBJECT({ title: STRING, startsAt: DATE_TIME, createdAt: DATE_TIME })),
  airtableSubmissions: ARRAY(OBJECT({ projectId: STRING, minutes: INTEGER, sentAt: DATE_TIME })),
  projectComments: ARRAY(OBJECT({ projectId: STRING, title: STRING, body: STRING, createdAt: DATE_TIME })),
  ideaVotes: ARRAY(OBJECT({ ideaTitle: STRING, value: INTEGER, votedAt: DATE_TIME })),
  ideaApplications: ARRAY(OBJECT({ ideaTitle: STRING, message: STRING, status: STRING, createdAt: DATE_TIME })),
  guidelinesAcknowledged: ARRAY(OBJECT({ version: STRING, ackedAt: DATE_TIME })),
  requisitionUses: ARRAY(OBJECT({ orderId: STRING, track: STRING, usedAt: DATE_TIME, itemId: NULLABLE_STRING, savedOre: { type: ["integer", "null"] } })),
  hackatimeProjects: ARRAY(OBJECT({ name: STRING, projectId: NULLABLE_STRING, totalSeconds: INTEGER, updatedAt: DATE_TIME })),
  shopSaves: ARRAY(OBJECT({ itemId: STRING, itemName: STRING, createdAt: DATE_TIME })),
  toolbeltBlocks: ARRAY(OBJECT({ handle: NULLABLE_STRING, createdAt: DATE_TIME })),
  supportTickets: ARRAY(OBJECT({
    title: STRING, text: STRING, status: STRING, createdAt: DATE_TIME,
    messages: ARRAY(OBJECT({ authorKind: STRING, text: STRING, createdAt: DATE_TIME })),
  })),
};

const EXPORT_FIELDS = ["profile", ...Object.keys(EXPORT_ARRAY_SCHEMAS), "hackatime", "slackBot", "format", "version", "exportedAt"];
const EXPORT_SCHEMA = {
  type: "object",
  required: EXPORT_FIELDS,
  properties: {
    profile: OBJECT({
      id: STRING, email: STRING, displayName: STRING, handle: NULLABLE_STRING, bio: NULLABLE_STRING, birthday: NULLABLE_DATE_TIME,
      hackClubAuthId: NULLABLE_STRING, verificationStatus: NULLABLE_STRING, hackClubAuthSyncedAt: NULLABLE_DATE_TIME,
      slackId: NULLABLE_STRING, joinedAt: DATE_TIME, statsVisible: { type: "boolean" }, avatar: {},
    }),
    ...EXPORT_ARRAY_SCHEMAS,
    hackatime: {
      oneOf: [
        { type: "object", required: ["linked"], properties: { linked: { type: "boolean", const: false } } },
        { type: "object", required: ["linked", "hackatimeUserId", "linkedAt", "lastSyncAt", "lastStatus"], properties: {
          linked: { type: "boolean", const: true }, hackatimeUserId: STRING, linkedAt: DATE_TIME,
          lastSyncAt: NULLABLE_DATE_TIME, lastStatus: NULLABLE_STRING,
        } },
      ],
    },
    slackBot: {
      type: "object",
      required: ["memoryConsent", "memoryFacts", "styleOptOut"],
      properties: { memoryConsent: { type: "boolean" }, memoryFacts: ARRAY(OBJECT({ text: STRING, createdAt: DATE_TIME, updatedAt: DATE_TIME })), styleOptOut: { type: "boolean" } },
    },
    format: { type: "string", const: "loadout-export" },
    version: { type: "integer", const: 1 },
    exportedAt: DATE_TIME,
  },
};

const ME_PROJECTS = "/api/v1/me/projects";

export const OPENAPI_DOCUMENT = {
  openapi: "3.1.0",
  info: {
    title: "LOADOUT public API",
    version: "1.0.0",
    summary: "Read only access to your own LOADOUT data and to the public parts of the program.",
    description:
      "Every route is GET. The API never accepts a write. Send a key you made in Settings as `Authorization: Bearer <key>`. " +
      `Keys can have these scopes: ${API_SCOPES.join(", ")}. ` +
      `Limits: ${API_LIMITS.keyPerMinute} requests a minute and ${API_LIMITS.keyPerDay} a day per key; ` +
      `${API_LIMITS.ipPerMinute} a minute per known address for all requests, or ${API_LIMITS.ipUnknownPerMinute} a minute when the address is unknown; ` +
      `the export ${API_LIMITS.exportPerDay} a day per person. Every response has X-Request-Id; rate-checked responses have X-RateLimit-* headers, and a 429 also has Retry-After. ` +
      "Errors are { error: { code, message } }.",
  },
  servers: [{ url: "/", description: "This site" }],
  tags: [
    { name: "me", description: "Your own data. Needs a key." },
    { name: "projects", description: "Public projects." },
    { name: "builders", description: "Public builder profiles." },
    { name: "stats", description: "Counts and leaderboards. Counts only, except a leaderboard row for a builder who turned it on." },
    { name: "docs", description: "This document and its reference page. No key needed." },
  ],
  paths: {
    "/api/v1/me": {
      get: operation({
        operationId: "getMe",
        summary: "Your profile",
        description: "Your own profile fields. Never your email, birthday, age or ids from other services.",
        tag: "me",
        scope: "profile",
        notFound: true,
        responseDescription: "The signed-in person.",
        responseSchema: { $ref: "#/components/schemas/Me" },
      }),
    },
    [ME_PROJECTS]: {
      get: operation({
        operationId: "listMyProjects",
        summary: "Your projects",
        description: "Your projects, newest first, with your own review reason if a reviewer wrote one.",
        tag: "me",
        scope: "projects",
        params: [LIMIT_PARAM, CURSOR_PARAM],
        badRequest: true,
        responseDescription: "A page of your projects.",
        responseSchema: PAGE_OF("OwnProject"),
      }),
    },
    "/api/v1/me/hours": {
      get: operation({
        operationId: "getMyHours",
        summary: "Your coded hours",
        description:
          "Hours coded in Hackatime, by day or week, with totals per project and per track. These are coded hours, not approved hours. " +
          "With no Hackatime link, source is none and the arrays are empty. The window can be 366 days at most.",
        tag: "me",
        scope: "hours",
        params: [DAY("from", "First day, inclusive. Default 30 days before to."), DAY("to", "Last day, inclusive. Default today (UTC)."), { name: "bucket", in: "query", description: "day or week (ISO weeks, Monday start).", schema: { type: "string", enum: ["day", "week"], default: "day" } }],
        badRequest: true,
        responseDescription: "The series and totals.",
        responseSchema: {
          type: "object",
          required: ["source", "from", "to", "bucket", "totalSeconds", "series", "byProject", "byTrack", "lastSyncAt", "lastStatus"],
          properties: {
            source: { type: "string", enum: ["hackatime", "none"] }, from: DATE, to: DATE,
            bucket: { type: "string", enum: ["day", "week"] }, totalSeconds: INTEGER,
            series: { type: "array", items: { type: "object", required: ["start", "seconds"], properties: { start: DATE, seconds: INTEGER } } },
            byProject: { type: "array", items: { type: "object", required: ["name", "seconds"], properties: { name: NULLABLE_STRING, seconds: INTEGER } } },
            byTrack: { type: "array", items: { type: "object", required: ["track", "seconds"], properties: { track: NULLABLE_STRING, seconds: INTEGER } } },
            lastSyncAt: NULLABLE_DATE_TIME, lastStatus: NULLABLE_STRING,
          },
        },
      }),
    },
    "/api/v1/me/tracks": {
      get: operation({
        operationId: "getMyTracks",
        summary: "Your track levels",
        description: "Level and shop discount on each track, from approved hours. Needs the profile scope (coded hours are the hours scope).",
        tag: "me",
        scope: "profile",
        responseDescription: "One row per track.",
        responseSchema: {
          type: "object",
          required: ["tracks"],
          properties: { tracks: { type: "array", items: { $ref: "#/components/schemas/TrackLevel" } } },
        },
      }),
    },
    "/api/v1/me/ledger": {
      get: operation({
        operationId: "listMyLedger",
        summary: "Your Ore ledger",
        description: "Your own Ore entries, newest first, with your balances. Other people's Ore is never included.",
        tag: "me",
        scope: "ledger",
        params: [LIMIT_PARAM, CURSOR_PARAM],
        badRequest: true,
        responseDescription: "Balances and a page of entries.",
        responseSchema: {
          type: "object",
          required: ["balance", "items", "nextCursor"],
          properties: {
            balance: { type: "object", required: ["confirmedOre", "pendingOre", "availableOre"], properties: { confirmedOre: INTEGER, pendingOre: INTEGER, availableOre: INTEGER } },
            items: { type: "array", items: { $ref: "#/components/schemas/LedgerEntry" } },
            nextCursor: { type: ["string", "null"] },
          },
        },
      }),
    },
    "/api/v1/me/activity": {
      get: operation({
        operationId: "getMyActivity",
        summary: "Your daily logged hours",
        description: "Self-reported journal hours per UTC day, zero where nothing was logged. Not approved hours. Window of 366 days at most.",
        tag: "me",
        scope: "activity",
        params: [DAY("from", "First day, inclusive. Default 90 days before to."), DAY("to", "Last day, inclusive. Default today (UTC).")],
        badRequest: true,
        responseDescription: "One row per day.",
        responseSchema: {
          type: "object",
          required: ["from", "to", "timezone", "days"],
          properties: {
            from: DATE, to: DATE, timezone: { type: "string", const: "UTC" },
            days: { type: "array", items: { type: "object", required: ["day", "loggedHours"], properties: { day: DATE, loggedHours: NUMBER } } },
          },
        },
      }),
    },
    "/api/v1/me/export": {
      get: operation({
        operationId: "exportMyData",
        summary: "Export everything we hold about you",
        description: `One JSON bundle of your profile, projects, journal, hours, ledger, orders, notifications, follows, blocks you made, and your keys without their secrets. Limited to ${API_LIMITS.exportPerDay} a day.`,
        tag: "me",
        scope: "export",
        notFound: true,
        responseDescription: "The export bundle, sent as an attachment.",
        responseSchema: EXPORT_SCHEMA,
      }),
    },
    "/api/v1/projects": {
      get: operation({
        operationId: "listProjects",
        summary: "Public projects",
        description:
          "Public projects, newest first. q searches titles, descriptions and owner handles; words in q can also be track:tools or by:handle. " +
          "Banned projects are left out, and so is anyone blocked either way with you.",
        tag: "projects",
        scope: "projects",
        params: [
          PROJECT_QUERY_PARAM,
          { name: "track", in: "query", description: "One track.", schema: { type: "string", enum: [...TRACKS] } },
          { name: "owner", in: "query", description: "One builder's handle (case-insensitive).", schema: { type: "string", minLength: 3, maxLength: 24, pattern: "^[A-Za-z][A-Za-z0-9_-]{2,23}$" } },
          LIMIT_PARAM,
          CURSOR_PARAM,
        ],
        badRequest: true,
        responseDescription: "A page of projects.",
        responseSchema: PAGE_OF("PublicProject"),
      }),
    },
    "/api/v1/projects/{id}": {
      get: operation({
        operationId: "getProject",
        summary: "One public project",
        description: "A single public project. Anything you may not see is 404.",
        tag: "projects",
        scope: "projects",
        params: [{ name: "id", in: "path", required: true, description: "Project id.", schema: { type: "string" } }],
        notFound: true,
        responseDescription: "The project.",
        responseSchema: { $ref: "#/components/schemas/PublicProject" },
      }),
    },
    "/api/v1/projects/{id}/journal": {
      get: operation({
        operationId: "listProjectJournal",
        summary: "A project's journal",
        description: "Journal entries on one public project, newest first.",
        tag: "projects",
        scope: "journal",
        params: [{ name: "id", in: "path", required: true, description: "Project id.", schema: { type: "string" } }, LIMIT_PARAM, CURSOR_PARAM],
        badRequest: true,
        notFound: true,
        responseDescription: "A page of journal entries.",
        responseSchema: PAGE_OF("JournalEntry"),
      }),
    },
    "/api/v1/builders": {
      get: operation({
        operationId: "listBuilders",
        summary: "Builders",
        description: "Builders with a handle, sorted by handle. Banned builders and anyone blocked either way with you are left out.",
        tag: "builders",
        scope: "profile",
        params: [BUILDER_QUERY_PARAM, LIMIT_PARAM, CURSOR_PARAM],
        badRequest: true,
        responseDescription: "A page of builders.",
        responseSchema: PAGE_OF("BuilderSummary"),
      }),
    },
    "/api/v1/builders/{handle}": {
      get: operation({
        operationId: "getBuilder",
        summary: "One builder",
        description: "A builder's public profile and how many public projects they have.",
        tag: "builders",
        scope: "profile",
        params: [{ name: "handle", in: "path", required: true, description: "The handle.", schema: { type: "string" } }],
        notFound: true,
        responseDescription: "The builder.",
        responseSchema: { $ref: "#/components/schemas/BuilderDetail" },
      }),
    },
    "/api/v1/stats/overview": {
      get: operation({
        operationId: "getStatsOverview",
        summary: "Latest overview counts",
        description: "Builders, active builders (last 7 days), hours logged and projects shipped, from the latest daily snapshot.",
        tag: "stats",
        scope: "stats",
        responseDescription: "The latest snapshot, or data null before the first snapshot runs.",
        responseSchema: SNAPSHOT("overview", OVERVIEW_DATA),
      }),
    },
    "/api/v1/stats/daily": {
      get: operation({
        operationId: "getStatsDaily",
        summary: "Daily history",
        description: "One row per written day for overview or tracks. Window of 366 days at most.",
        tag: "stats",
        scope: "stats",
        params: [
          { name: "kind", in: "query", description: "overview or tracks.", schema: { type: "string", enum: ["overview", "tracks"], default: "overview" } },
          DAY("from", "First day, inclusive. Default 30 days before to."),
          DAY("to", "Last day, inclusive. Default today (UTC)."),
        ],
        badRequest: true,
        responseDescription: "The days in the window.",
        responseSchema: {
          type: "object",
          required: ["kind", "from", "to", "days"],
          properties: {
            kind: { type: "string", enum: ["overview", "tracks"] }, from: DATE, to: DATE,
            days: { type: "array", items: { oneOf: [SNAPSHOT("overview", OVERVIEW_DATA), SNAPSHOT("tracks", TRACKS_DATA)] } },
          },
        },
      }),
    },
    "/api/v1/stats/tracks": {
      get: operation({
        operationId: "getStatsTracks",
        summary: "Latest track counts",
        description: "Hours and builders per track, from the latest daily snapshot.",
        tag: "stats",
        scope: "stats",
        responseDescription: "The latest snapshot, or data null before the first snapshot runs.",
        responseSchema: SNAPSHOT("tracks", TRACKS_DATA),
      }),
    },
    "/api/v1/leaderboards/hours": {
      get: operation({
        operationId: "getHoursLeaderboard",
        summary: "Hours leaderboard",
        description: `Handle and hours only, at most ${LEADERBOARD_ROWS} rows. Only builders who turned statsVisible on are listed.`,
        tag: "stats",
        scope: "stats",
        params: [{ name: "window", in: "query", description: "week (last 7 days) or all.", schema: { type: "string", enum: ["week", "all"], default: "week" } }],
        badRequest: true,
        responseDescription: "The ranked rows.",
        responseSchema: {
          type: "object",
          required: ["window", "asOf", "items"],
          properties: {
            window: { type: "string", enum: ["week", "all"] }, asOf: { type: ["string", "null"], format: "date" },
            items: { type: "array", items: { type: "object", required: ["rank", "handle", "hours"], properties: { rank: INTEGER, handle: STRING, hours: NUMBER } } },
          },
        },
      }),
    },
    "/api/v1/openapi.yaml": {
      get: operation({
        operationId: "getOpenApiDocument",
        summary: "This document",
        description: "The OpenAPI 3.1 document as YAML. No key needed.",
        tag: "docs",
        anonymous: true,
        responseDescription: "The document (text/yaml).",
        responseContentType: "text/yaml",
        responseSchema: { type: "string" },
      }),
    },
    "/api/v1/docs": {
      get: operation({
        operationId: "getApiDocs",
        summary: "Reference page",
        description: "A single HTML page: endpoints, scopes, limits and an example. No key needed and no scripts.",
        tag: "docs",
        anonymous: true,
        responseDescription: "The reference page (text/html).",
        responseContentType: "text/html",
        responseSchema: { type: "string" },
      }),
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        description: "A key made in Settings, in the form ldk_ followed by 43 characters.",
      },
    },
    responses: {
      BadRequest: errorResponse("A query value is not valid. The message says which one."),
      Unauthorized: errorResponse("No key, or the key is unknown, revoked or expired."),
      Forbidden: errorResponse("The key does not have the scope this route needs, or the account cannot use the API."),
      NotFound: errorResponse("Nothing with that id or handle is visible to you."),
      InternalServerError: {
        description: "The request could not be completed because the server failed.",
        headers: REQUEST_ID_HEADER,
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
      RateLimited: {
        description: "Too many requests. Retry-After says how many seconds to wait.",
        headers: {
          ...REQUEST_ID_HEADER,
          ...RATE_LIMIT_HEADERS,
          "Retry-After": { schema: { type: "integer" } },
        },
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: { code: { type: "string" }, message: { type: "string" } },
          },
        },
      },
      Me: {
        type: "object",
        required: ["id", "handle", "displayName", "bio", "joinedAt", "statsVisible"],
        properties: {
          id: STRING,
          handle: NULLABLE_STRING,
          displayName: STRING,
          bio: NULLABLE_STRING,
          joinedAt: DATE_TIME,
          statsVisible: { type: "boolean" },
        },
      },
      OwnProject: {
        type: "object",
        description: "A project of yours, with status, approved hours and your review reason.",
        required: ["id", "title", "description", "track", "status", "isUpdate", "approvedHours", "reviewNote", "repoUrl", "demoUrl", "createdAt", "submittedAt", "firstShippedAt"],
        properties: {
          id: STRING, title: STRING, description: NULLABLE_STRING, track: NULLABLE_STRING, status: STRING,
          isUpdate: { type: "boolean" }, approvedHours: NUMBER, reviewNote: NULLABLE_STRING,
          repoUrl: NULLABLE_STRING, demoUrl: NULLABLE_STRING, createdAt: DATE_TIME,
          submittedAt: NULLABLE_DATE_TIME, firstShippedAt: NULLABLE_DATE_TIME,
        },
      },
      PublicProject: {
        type: "object",
        required: ["id", "title", "description", "track", "status", "ownerHandle", "approvedHours", "repoUrl", "demoUrl", "createdAt"],
        properties: {
          id: STRING, title: STRING, description: NULLABLE_STRING, track: NULLABLE_STRING, status: STRING,
          ownerHandle: NULLABLE_STRING, approvedHours: NUMBER, repoUrl: NULLABLE_STRING, demoUrl: NULLABLE_STRING, createdAt: DATE_TIME,
        },
      },
      JournalEntry: {
        type: "object",
        required: ["id", "title", "body", "hours", "status", "createdAt", "updatedAt"],
        properties: {
          id: STRING, title: STRING, body: STRING, hours: NUMBER, status: STRING, createdAt: DATE_TIME, updatedAt: DATE_TIME,
        },
      },
      LedgerEntry: {
        type: "object",
        required: ["id", "amountOre", "status", "kind", "reason", "projectId", "createdAt", "confirmedAt"],
        properties: {
          id: STRING, amountOre: INTEGER, status: STRING, kind: STRING, reason: STRING,
          projectId: NULLABLE_STRING, createdAt: DATE_TIME, confirmedAt: NULLABLE_DATE_TIME,
        },
      },
      TrackLevel: {
        type: "object",
        required: ["track", "approvedHours", "level", "levelCap", "discountPercent", "hoursToNextLevel"],
        properties: {
          track: { type: "string", enum: [...TRACKS] }, approvedHours: NUMBER, level: INTEGER, levelCap: INTEGER,
          discountPercent: NUMBER, hoursToNextLevel: { type: ["number", "null"] },
        },
      },
      BuilderSummary: {
        type: "object",
        required: ["handle", "bio", "joinedAt"],
        properties: BUILDER_SUMMARY_PROPERTIES,
      },
      BuilderDetail: {
        type: "object",
        required: ["handle", "bio", "joinedAt", "projectCount"],
        properties: { ...BUILDER_SUMMARY_PROPERTIES, projectCount: INTEGER },
      },
    },
  },
};

function errorResponse(description: string) {
  return {
    description,
    headers: { ...REQUEST_ID_HEADER, ...RATE_LIMIT_HEADERS },
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  };
}

// No anchors: the shared field schemas would otherwise pass the alias limit YAML parsers apply by default.
export const OPENAPI_YAML = stringify(OPENAPI_DOCUMENT, { lineWidth: 0, aliasDuplicateObjects: false });
