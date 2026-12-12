// A fetch stand-in for tests that replace globalThis.fetch or inject a fetch. Bun's typeof fetch also has preconnect,
// which a stub never calls, so it is supplied here rather than cast away.
export function fetchStub(impl: (input: string | URL | Request, init?: RequestInit) => Promise<Response>): typeof fetch {
  return Object.assign(impl, { preconnect: () => {} });
}
