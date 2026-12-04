/** Populated once at boot from auth.test(), read everywhere else. */
export const botIdentity: { userId: string | null; appId: string | null; teamId: string | null } = {
  userId: null,
  appId: null,
  teamId: null,
};

export function setBotIdentity(userId: string, appId: string, teamId?: string): void {
  botIdentity.userId = userId;
  botIdentity.appId = appId;
  if (teamId) botIdentity.teamId = teamId;
}

export function isBotMessage(m: { bot_id?: string; subtype?: string; authorbot?: boolean }): boolean {
  return Boolean(m.bot_id) || m.subtype === "bot_message" || m.subtype === "file_comment";
}
