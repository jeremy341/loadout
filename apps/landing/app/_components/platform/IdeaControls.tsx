"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Dialog, DialogActions, DialogBody } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { applyAction, createIdeaAction, decideAction, setStatusAction, voteAction } from "@/app/(platform)/dashboard/(shell)/ideas/actions";
import type { FormState } from "@/lib/platform/actions";
import { APPLY_MAX, APPLY_MIN, IDEA_BODY_MAX, IDEA_BODY_MAX_WORDS, IDEA_BODY_MIN, clampWords, countWords, IDEA_TITLE_MAX, IDEA_TITLE_MIN, MAX_OPEN_IDEAS } from "@/lib/platform/ideas";
import "./ideas.css";

const idle: FormState = { status: "idle" };

// The answer to a form or a small action. A refusal is a live error Callout; a confirmation is a quiet status line.
function Message({ state }: Readonly<{ state: FormState }>) {
  if (state.status === "idle") return null;
  if (state.status === "error") return <Callout tone="error" live className="pf-id-callout">{state.message}</Callout>;
  return <p className="pf-id-note" role="status">{state.message}</p>;
}

// The count beside a capped field. A message appears only while the text is too short or at the cap; both share one grid cell,
// so the line keeps its height while the builder types. Only reaching the limit is announced.
function Counter({ id, value, min, max, words }: Readonly<{ id: string; value: string; min: number; max: number; words?: boolean }>) {
  // The cap is in characters, or in words for an idea's text; the minimum is always characters.
  const typed = value.trim().length;
  const used = words ? countWords(value) : value.length;
  const unit = words ? "words" : "characters";
  const full = used >= max;
  const short = !full && typed > 0 && typed < min;
  return (
    <>
      <p className="pf-id-counter" id={id} data-limit={full || undefined}>
        <span className="pf-id-counter-msg">
          <span data-on={short || undefined}>At least {min} characters</span>
          <span data-on={full || undefined}>Limit reached</span>
        </span>
        <span className="pf-id-counter-num">{used} / {max}{words ? " words" : ""}</span>
      </p>
      <span className="pf-sr" role="status">{full ? `Limit reached: ${max} ${unit}.` : ""}</span>
    </>
  );
}

// 7 by 7 pixel arrows. Solid when the vote is on, hollow when it is not, so the state does not depend on colour.
const ARROW_SOLID = "M3 0h1v1H3zM2 1h3v1H2zM1 2h5v1H1zM0 3h7v1H0zM2 4h3v3H2z";
const ARROW_HOLLOW = "M3 0h1v1H3zM2 1h1v1H2zM4 1h1v1H4zM1 2h1v1H1zM5 2h1v1H5zM0 3h3v1H0zM4 3h3v1H4zM2 4h1v3H2zM4 4h1v3H4zM3 6h1v1H3z";

function Arrow({ down = false, solid }: Readonly<{ down?: boolean; solid: boolean }>) {
  return (
    <svg viewBox="0 0 7 7" width="21" height="21" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path d={solid ? ARROW_SOLID : ARROW_HOLLOW} transform={down ? "rotate(180 3.5 3.5)" : undefined} />
    </svg>
  );
}

// Score and up/down totals are optimistic while the action runs, then replaced by the persisted server totals. Authors can read
// their totals but never get a vote control.
export function IdeaVote({ ideaId, ideaTitle, score, up, down, myVote, own }: Readonly<{
  ideaId: string;
  ideaTitle: string;
  score: number;
  up: number;
  down: number;
  myVote: 1 | -1 | 0;
  own: boolean;
}>) {
  const [vote, setVote] = useState({ score, up, down, mine: myVote });
  const [seen, setSeen] = useState({ ideaId, score, up, down, mine: myVote });
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  if (seen.ideaId !== ideaId || seen.score !== score || seen.up !== up || seen.down !== down || seen.mine !== myVote) {
    const current = { ideaId, score, up, down, mine: myVote };
    setSeen(current);
    setVote({ score, up, down, mine: myVote });
  }

  function press(value: 1 | -1) {
    if (busy.current) return;
    busy.current = true;
    const before = vote;
    const mine = before.mine === value ? 0 : value;
    const nextUp = before.up - Number(before.mine === 1) + Number(mine === 1);
    const nextDown = before.down - Number(before.mine === -1) + Number(mine === -1);
    setVote({ mine, up: nextUp, down: nextDown, score: nextUp - nextDown });
    setMessage("");
    startTransition(async () => {
      try {
        const result = await voteAction(ideaId, mine);
        if (result.ok) {
          setVote({ score: result.score, up: result.up, down: result.down, mine: result.myVote });
        } else {
          setVote(before);
          setMessage(result.message);
        }
      } catch (e) {
        setVote(before);
        setMessage(e instanceof Error && e.message.length < 120 && /\.$/.test(e.message) ? e.message : "Could not vote. Try again.");
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <div className="pf-id-vote" data-own={own || undefined} aria-busy={pending || undefined}>
      {own ? null : (
          <Button variant="ghost" className="pf-id-arrow" aria-label={`Upvote: ${ideaTitle}`} aria-pressed={vote.mine === 1} disabled={pending} onClick={() => press(1)}>
            <Arrow solid={vote.mine === 1} />
          </Button>
        )}
        <div className="pf-id-vote-summary" aria-live="polite" aria-atomic="true">
          <span className="pf-id-score" aria-hidden="true">{vote.score}</span>
          <span className="pf-sr">Score {vote.score}. {vote.up} up votes and {vote.down} down votes.</span>
        </div>
        {own ? null : (
          <Button variant="ghost" className="pf-id-arrow" aria-label={`Downvote: ${ideaTitle}`} aria-pressed={vote.mine === -1} disabled={pending} onClick={() => press(-1)}>
            <Arrow down solid={vote.mine === -1} />
          </Button>
        )}
      <span className="pf-id-tally" aria-hidden="true">
        <span>{vote.up} up</span><span className="pf-id-tally-dot"> · </span><span>{vote.down} down</span>
      </span>
      {own ? <span className="pf-id-yours">Your idea</span> : null}
      {message ? <span className="pf-id-vote-msg" role="alert">{message}</span> : null}
    </div>
  );
}

// "Apply to build this" opens a small form for the message to the author. After it is sent the button gives way to the Applied
// line. `primary` is for the idea page, where applying is the screen's one filled button.
export function IdeaApply({ ideaId, applied, primary = false }: Readonly<{ ideaId: string; applied: boolean; primary?: boolean }>) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(applyAction, idle);
  const [message, setMessage] = useState("");
  const fieldId = useId();
  const formId = useId();
  const done = applied || state.status === "saved";

  useEffect(() => {
    if (open) document.getElementById(fieldId)?.focus();
  }, [open, fieldId]);

  if (done) return <p className="pf-id-applied">Applied. The author has your message.</p>;

  return (
    <div className="pf-id-apply">
      <Button variant={open ? "ghost" : primary ? "primary" : "secondary"} aria-expanded={open} aria-controls={formId} onClick={() => setOpen(!open)}>{open ? "Hide application form" : "Apply to build this"}</Button>
      {open ? (
        // The typed message stays in component state if the builder hides the form and reopens it.
        <form id={formId} action={action} className="pf-id-form" onKeyDown={(event) => { if (event.key === "Escape" && message.trim() === "") setOpen(false); }}>
          <input type="hidden" name="ideaId" value={ideaId} />
          <Field label="Tell the author why you and what you would build" id={fieldId} required>
            <Textarea
              name="message"
              rows={4}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              minLength={APPLY_MIN}
              maxLength={APPLY_MAX}
              aria-describedby={`${fieldId}-count`}
            />
            <Counter id={`${fieldId}-count`} value={message} min={APPLY_MIN} max={APPLY_MAX} />
          </Field>
          <div className="pf-id-form-row">
            <Button type="submit" variant={primary ? "primary" : "secondary"} loading={pending} loadingLabel="Sending">Send application</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
          <Message state={state} />
        </form>
      ) : null}
    </div>
  );
}

// "Share idea" opens the form in the platform's modal. Titles and bodies have the lib limits; you can have five open ideas. A
// draft stays in the form while the modal is closed. A shared idea closes the modal and leaves a link to it under the button.
export function IdeaComposer({ openCount }: Readonly<{ openCount: number }>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(async (prev: FormState, formData: FormData): Promise<FormState> => {
    const result = await createIdeaAction(prev, formData);
    if (result.status === "saved") {
      setTitle("");
      setBody("");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, idle);
  const titleId = useId();
  const bodyId = useId();
  const full = openCount >= MAX_OPEN_IDEAS;

  return (
    <div className="pf-id-share">
      <Button variant="primary" aria-haspopup="dialog" onClick={() => setOpen(true)}>Share idea</Button>
      {state.status === "saved" ? (
        <span className="pf-id-note pf-id-saved" role="status">{state.message} {state.href ? <Link href={state.href}>Open it</Link> : null}</span>
      ) : null}
      <Dialog open={open} onClose={() => setOpen(false)} title="Share an idea" size="form" initialFocus="input[name=title]" busy={pending}>
        {full ? (
          <DialogBody>
            <p className="pf-id-note">You have {MAX_OPEN_IDEAS} open ideas. Close one to share another.</p>
          </DialogBody>
        ) : (
          <form action={action} className="pf-id-compose" aria-label="Share an idea">
            <DialogBody className="pf-id-fields">
              <Field label="Title" id={titleId}>
                <Input name="title" autoComplete="off" required value={title} onChange={(event) => setTitle(event.target.value)} minLength={IDEA_TITLE_MIN} maxLength={IDEA_TITLE_MAX} aria-describedby={`${titleId}-count`} />
              </Field>
              <Counter id={`${titleId}-count`} value={title} min={IDEA_TITLE_MIN} max={IDEA_TITLE_MAX} />
              <Field label="What do you want to build, and who could help?" id={bodyId}>
                <Textarea name="body" rows={5} required value={body} onChange={(event) => setBody(clampWords(event.target.value, IDEA_BODY_MAX_WORDS))} minLength={IDEA_BODY_MIN} maxLength={IDEA_BODY_MAX} aria-describedby={`${bodyId}-count`} />
              </Field>
              <Counter id={`${bodyId}-count`} value={body} min={IDEA_BODY_MIN} max={IDEA_BODY_MAX_WORDS} words />
              {state.status === "error" ? <Message state={state} /> : null}
            </DialogBody>
            <DialogActions>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
              <Button type="submit" variant="primary" loading={pending} loadingLabel="Sharing">Share idea</Button>
            </DialogActions>
          </form>
        )}
      </Dialog>
    </div>
  );
}

// Accept or Decline one pending application (the author's view).
export function IdeaDecide({ ideaId, applicationId }: Readonly<{ ideaId: string; applicationId: string }>) {
  const [state, action, pending] = useActionState(decideAction, idle);
  return (
    <form action={action} className="pf-id-decide">
      <input type="hidden" name="ideaId" value={ideaId} />
      <input type="hidden" name="applicationId" value={applicationId} />
      <Button type="submit" name="decision" value="accept" disabled={pending}>Accept</Button>
      <Button type="submit" name="decision" value="decline" variant="ghost" disabled={pending}>Decline</Button>
      <Message state={state} />
    </form>
  );
}

// The author closes an open or taken idea, or reopens a closed one (while under the open limit).
export function IdeaStatusControl({ ideaId, status }: Readonly<{ ideaId: string; status: "open" | "taken" | "closed" }>) {
  const [state, action, pending] = useActionState(setStatusAction, idle);
  const next = status === "closed" ? "open" : "closed";
  return (
    <form action={action} className="pf-id-decide">
      <input type="hidden" name="ideaId" value={ideaId} />
      <input type="hidden" name="status" value={next} />
      <Button type="submit" variant="ghost" disabled={pending}>{status === "closed" ? "Reopen this idea" : "Close this idea"}</Button>
      <Message state={state} />
    </form>
  );
}
