// How a moderation log action reads, on the ban log and on a builder's page.
export const LOG_LABEL: Record<string, string> = { ban: "Banned", unban: "Lifted", propose: "Proposed", warn: "Warned", overturn: "Overturned", withdraw: "Withdrawn" };
export const LOG_TONE: Record<string, "danger" | "success" | "warning"> = { ban: "danger", unban: "success", propose: "warning", warn: "warning", overturn: "success", withdraw: "success" };
