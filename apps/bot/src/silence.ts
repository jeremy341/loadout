// Quiet-channel rules for recaps, summaries, orphan replies and avatars.
// Private replies, safeguarding and outbox delivery can still run.

export type SilenceSettings = { silencedChannelIds?: readonly string[]; reviewChannelId?: string };

export function isSilencedChannel(channel: string, settings: SilenceSettings): boolean {
  return (settings.silencedChannelIds ?? []).includes(channel);
}

export function isReviewChannel(channel: string, settings: SilenceSettings): boolean {
  return Boolean(settings.reviewChannelId) && channel === settings.reviewChannelId;
}

// The channels where a name-triggered request gets no reply: the silenced ones and the review channel.
export function isQuietChannel(channel: string, settings: SilenceSettings): boolean {
  return isSilencedChannel(channel, settings) || isReviewChannel(channel, settings);
}
