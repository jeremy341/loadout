// Names for the strings the bot passes around. To the compiler each one is a plain string: the name says what a value holds
// and checks nothing. Text that is safe to send to Slack has its own checked type, SafeText (slack/egress-text.ts).

// Text that has not been escaped for Slack: typed by a person, taken from the site or a model, or written in the code.
export type RawText = string;
export type BotName = string;
export type UserId = string;
export type ChannelId = string;
// A calendar day as YYYY-MM-DD.
export type DayText = string;
// A web address that has not been checked yet.
export type LinkAddress = string;
