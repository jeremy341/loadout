// Per-person approved project time for participant progress surfaces. Ore balances remain in ledger-data.ts.
import { ownTrackProjects } from "./api-v1/queries-data";
import { getOwnProfile } from "./profile-data";
import { approvedHoursByTrack, trackProgress, type Track, type TrackProgress } from "./progress";

export async function trackProgressForPerson(personId: string): Promise<TrackProgress[]> {
  if (!(await getOwnProfile(personId))) return trackProgress();
  return trackProgress(await ownTrackProjects(personId));
}

export async function approvedTrackHoursForPerson(personId: string): Promise<Record<Track, number>> {
  return approvedHoursByTrack(await trackProgressForPerson(personId));
}
