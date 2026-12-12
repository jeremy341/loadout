// The environment a function reads when a test passes one in. Next's types make NODE_ENV a required key of
// NodeJS.ProcessEnv, but a test passes only the keys it sets. The cast is the one place that says so: a key that is not
// passed reads as undefined, exactly as it does for the real process environment.
export function processEnv(vars: Record<string, string>): NodeJS.ProcessEnv {
  return vars as NodeJS.ProcessEnv;
}
