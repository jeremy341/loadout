"use client";
// Upload shop items from a CSV file: choose it, see what would be added and what is already there, choose replace or skip for each of
// those, then import. The server parses and checks the file both times.
import { useState, useTransition } from "react";
import { Badge, Button, Callout, Checkbox, Muted } from "@/reviewer-dash/app/_ui/ui";
import { CSV_BYTES_MAX, CSV_ROWS_MAX } from "@/lib/platform/shop-item-rules";
import { checkShopCsv, importShopCsv, type CsvPreview } from "./real-actions";

export function CsvImport() {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [replace, setReplace] = useState<string[]>([]);
  const [silent, setSilent] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function choose(file: File | undefined) {
    setPreview(null);
    setReplace([]);
    setDone(null);
    if (!file) return;
    if (file.size > CSV_BYTES_MAX) return setPreview({ ok: false, errors: ["The file is too large."] });
    const text = await file.text();
    setSource(text);
    start(async () => setPreview(await checkShopCsv(text)));
  }

  // What the button will write: every new name, and the taken names ticked for replacing.
  const writes = preview?.ok ? preview.items.filter((item) => item.currentOre === null || replace.includes(item.name)).length : 0;

  function run() {
    start(async () => {
      const result = await importShopCsv(source, replace, silent);
      if (!result.ok) return setPreview(result);
      setPreview(null);
      setDone(`Added ${result.added}, replaced ${result.replaced}, skipped ${result.skipped}.${result.errors.length ? ` ${result.errors.join(" ")}` : ""}`);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <input type="file" accept=".csv,text/csv" className="hc-file" aria-label="CSV file of shop items" disabled={pending} onChange={(event) => void choose(event.target.files?.[0])} />
      <Muted className="text-xs">
        First line names the columns: name and price (Ore) are needed; description, kind, tracks (split with ;), delivery (parcel or digital),
        stock and limited are optional. Up to {CSV_ROWS_MAX} items.
      </Muted>
      <div aria-live="polite" className="flex flex-col gap-3">
        {preview && !preview.ok ? (
          <Callout tone="danger" icon="important">
            <ul className="list-inside list-disc">
              {preview.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </Callout>
        ) : null}
        {done ? <Callout tone="success" icon="checkmark">{done}</Callout> : null}
      </div>
      {preview?.ok ? (
        <>
          {preview.ignored.length ? <p className="hc-caption text-sm">Columns not used: {preview.ignored.join(", ")}.</p> : null}
          <ul className="flex flex-col gap-2">
            {preview.items.map((item) => (
              <li key={item.name} className="flex flex-wrap items-center gap-2">
                <span className="font-bold [overflow-wrap:anywhere]">{item.name}</span>
                <Muted>{item.baseOre.toLocaleString("en-GB")} Ore</Muted>
                {item.currentOre === null ? (
                  <Badge tone="success">New</Badge>
                ) : (
                  <>
                    <Badge tone="warning">Already there at {item.currentOre.toLocaleString("en-GB")} Ore</Badge>
                    <Checkbox
                      label={`Replace ${item.name}`}
                      checked={replace.includes(item.name)}
                      onChange={(event) => setReplace((names) => (event.target.checked ? [...names, item.name] : names.filter((name) => name !== item.name)))}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
          <Checkbox label="Save silently (no shop channel post)" checked={silent} onChange={(event) => setSilent(event.target.checked)} />
          <div>
            <Button type="button" disabled={pending || writes === 0} onClick={run}>
              {pending ? "Importing…" : `Import ${writes} item${writes === 1 ? "" : "s"}`}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
