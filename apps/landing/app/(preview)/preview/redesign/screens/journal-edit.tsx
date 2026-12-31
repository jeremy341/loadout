import { JournalWriter } from "@/app/_components/platform/JournalWriter";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { LONG_ENTRY, WRITER_PROJECT } from "./drill-bot";

export default function JournalEditScreen() {
  return (
    <FocusFrame>
      <JournalWriter data={{ project: WRITER_PROJECT, open: true, entry: { ...LONG_ENTRY, lapseUrl: null }, photos: [], keptPhotoIds: [] }} uploadsOn />
    </FocusFrame>
  );
}
