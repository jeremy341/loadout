// Printed by scripts/deploy-nest.sh after the required settings pass. Never stops a deploy.
import { envWarnings } from "./container-env.mjs";

for (const line of envWarnings(process.env)) console.log(`Warning: ${line}`);
