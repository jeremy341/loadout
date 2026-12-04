import { App } from "@slack/bolt";
import express from "express";
import { requireSlackEnv } from "../env.js";
import { runtime } from "../runtime.js";

const { token, appToken } = requireSlackEnv();


// Slack side: Socket Mode only. No HTTP receiver and no /slack/events route,
// because Hannes has no public hostname.
export const app = new App({ token, appToken, socketMode: true });

// In-cluster HTTP side (PORT): /healthz, /api/external/* and /webhooks/*.
// Nothing Slack-facing is served here — Slack cannot reach this box.
export const http = express();
http.disable("x-powered-by");
