"use client";

import MDEditor, { commands, type ICommand } from "@uiw/react-md-editor";
import { cloneElement, isValidElement, useMemo, useState, type SVGProps } from "react";
import { JOURNAL_BODY_RAW_MAX } from "@/lib/platform/journal";
import { JournalMarkdown } from "./JournalMarkdown";
import "./project-stasis.css";

// The writing box, the editor Stasis uses: the toolbar, the text on the left and the entry as it will read on the right. It only loads
// in the browser (JournalWriter imports it with ssr off). Two things differ from the package's defaults: the preview is drawn by
// JournalMarkdown, so raw HTML never runs, and Tab leaves the box instead of indenting, so the keyboard is not trapped. The HTML
// comment button is left out, because an entry shows HTML as typed.
const named = (command: ICommand, label: string): ICommand => ({ ...command, buttonProps: { ...command.buttonProps, "aria-label": label, title: label } });

// The package draws its icons as unnamed images. The button already has the name, so the icon is hidden from screen readers.
const quiet = (command: ICommand): ICommand => ({
  ...command,
  icon: isValidElement<SVGProps<SVGSVGElement>>(command.icon) ? cloneElement(command.icon, { "aria-hidden": true, role: undefined }) : command.icon,
});

type Props = Readonly<{
  value: string;
  onChange: (next: string) => void;
  // Opens the file picker. Without it (uploads are off) the image button writes the Markdown for an outside picture.
  onPickPhoto: (() => void) | null;
  id: string;
  describedBy?: string;
  invalid?: boolean;
}>;

export default function JournalEditor({ value, onChange, onPickPhoto, id, describedBy, invalid }: Props) {
  // Side by side needs room for two columns; a narrow screen starts on the text and switches with the Preview button.
  const [mode] = useState<"live" | "edit">(() => (window.matchMedia("(min-width: 900px)").matches ? "live" : "edit"));
  const toolbar = useMemo(
    () =>
      commands
        .getCommands()
        .filter((command) => command.name !== "comment")
        .map((command) => quiet(command.name === "image" && onPickPhoto ? named({ ...command, execute: () => onPickPhoto() }, "Add a photo") : command)),
    [onPickPhoto],
  );
  const views = useMemo(
    () => [named(commands.codeEdit, "Write"), named(commands.codeLive, "Write and preview"), named(commands.codePreview, "Preview"), commands.divider, commands.fullscreen].map(quiet),
    [],
  );

  return (
    <MDEditor
      value={value}
      onChange={(next) => onChange(next ?? "")}
      height={400}
      preview={mode}
      defaultTabEnable
      commands={toolbar}
      extraCommands={views}
      textareaProps={{
        id,
        placeholder: "Describe what you did in this session...",
        maxLength: JOURNAL_BODY_RAW_MAX,
        "aria-describedby": describedBy,
        "aria-invalid": invalid || undefined,
      }}
      components={{
        preview: (source) => (
          <div data-testid="journal-preview">
            {source.trim() ? <JournalMarkdown source={source} className="pf-md pf-jw-md-preview" /> : <p className="pf-muted pf-jw-md-preview">Your entry shows here as you write.</p>}
          </div>
        ),
      }}
    />
  );
}
