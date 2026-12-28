import { JournalWriter } from "@/app/_components/platform/JournalWriter";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { WRITER_PROJECT } from "./drill-bot";

export default function JournalNewScreen() {
  return (
    <FocusFrame>
      <JournalWriter data={{ project: WRITER_PROJECT, open: true, entry: null, photos: [], keptPhotoIds: [] }} uploadsOn />
    </FocusFrame>
  );
}
