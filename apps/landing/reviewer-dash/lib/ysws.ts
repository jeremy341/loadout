// Pixl checks a ship against the public YSWS archive over the network. No archive is connected here, so nothing is compared
// and the review screen says so.
export interface YswsShip {
  ysws: string;
  approvedAt: string | null;
  hours: number;
  codeUrl: string;
  demoUrl: string;
  description: string;
  urlMatch: boolean;
}

export async function yswsShipsFor(
  slackId: string | null | undefined,
  repoUrl: string | null,
  demoUrl: string | null,
): Promise<YswsShip[]> {
  void slackId;
  void repoUrl;
  void demoUrl;
  return [];
}

export type ReviewArchiveStatus = "ready" | "loading" | "unavailable" | "not_connected";

export type ReviewArchiveLookup = {
  status: ReviewArchiveStatus;
  ships: YswsShip[];
};

export async function yswsShipsForReview(
  slackId: string | null | undefined,
  repoUrl: string | null,
  demoUrl: string | null,
  maxWaitMs = 1500,
): Promise<ReviewArchiveLookup> {
  void maxWaitMs;
  return { status: "not_connected", ships: await yswsShipsFor(slackId, repoUrl, demoUrl) };
}
