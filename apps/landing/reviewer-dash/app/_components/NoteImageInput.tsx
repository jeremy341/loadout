"use client";

// The note's screenshot field. A file over the limit stops the form in the browser: the server would refuse the whole request.
export default function NoteImageInput({ maxBytes }: { maxBytes: number }) {
  return (
    <input
      name="image"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      className="hc-file"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.setCustomValidity(file && file.size > maxBytes ? "That screenshot is over 3 MB." : "");
        event.target.reportValidity();
      }}
    />
  );
}
