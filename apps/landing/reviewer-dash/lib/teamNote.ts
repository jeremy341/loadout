// The one sentence every team and role edit control carries (Team and roles, Reviewers, a reviewer's page, the Tickets helper card and the
// Fulfilment fulfiller card). It opens with "Sample data." like the notices in app/actions-people.ts ("Sample data. Nothing was saved.").
//
// What it says is what the code does: the roster and the team log are the in-memory sample store (lib/sample/people-data.ts), empty
// again after a restart; a role change is also written to the account's role grants (persistTeamRoleChange) when the handle names an
// account, and that part survives a restart. A plain module so a page, a client component and a test can all import it.
export const TEAM_SAMPLE_NOTE = "The roster and the team log reset when the server restarts. A role change is also saved to the account when the handle matches one.";
