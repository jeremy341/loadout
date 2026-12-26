// Prints what is still missing for the services that have no client yet. It reads settings only: no network call, and it prints
// variable names and statuses, never configured values. The launch checklist is in docs/development/OPERATIONS.md.
import { placeholderStatuses } from "../lib/platform/integrations/placeholders";

for (const line of await placeholderStatuses()) console.log(`${line.state.padEnd(26)}${line.message}`);
console.log("\nNone of these services is connected. Nothing is sent to them.");
