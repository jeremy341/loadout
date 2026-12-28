// What each API permission reads, in the words Settings shows beside its checkbox. Pure text, so any page can use it. The permissions
// themselves are API_SCOPES in api-keys.ts.
export const SCOPE_INFO: Record<string, { label: string; meaning: string }> = {
  profile: { label: "Profile", meaning: "Your name, handle and bio." },
  projects: { label: "Projects", meaning: "Your projects and their status." },
  journal: { label: "Journal", meaning: "Your journal entries." },
  hours: { label: "Hours", meaning: "Your tracked and approved hours." },
  ledger: { label: "Ledger", meaning: "Your Ore balance and what moved it." },
  activity: { label: "Activity", meaning: "Your day by day activity." },
  export: { label: "Export", meaning: "Everything above as one file." },
  stats: { label: "Stats", meaning: "Your totals, levels and streaks." },
};
