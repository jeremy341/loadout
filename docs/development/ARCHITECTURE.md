# Current application architecture

Implemented public application: Next.js App Router in `apps/landing`. It serves the homepage and program-draft Docs. The same app holds the participant platform (`app/(platform)`) and reviewer desk (`app/(reviewer)`), and `apps/bot` is the Slack bot; those are [staging work](staging-posture.md), not live participant, economy, reviewer, order or event services. The bot's behaviour is in [its README](../../apps/bot/README.md) and its setup in [Slack bot operations](slack-bot-operations.md). The rest of this page covers the public application.

## Public Docs

```text
content/docs/*.md
  → validated public catalog + shared Markdown heading IDs
  → static /docs/[slug] pages + grouped navigation
  → static /docs/search-index.json
  → browser-local MiniSearch
```

Frontmatter supplies title/description/group/order/status; filenames supply URL slugs. Server-side file reading never enters client components. ReactMarkdown renders safe Markdown with GFM support and no raw HTML/MDX execution. A shared heading transform powers both article IDs and contents navigation.

The search index contains reviewed public headings/text only. Internal docs, plans, design history and source repositories are not scanned or published.

The Docs layout owns bounded sidebar, article and contents panes. Native scrolling stays inside them; scrollbar chrome is hidden. SmoothScroll detects /docs and /dashboard and disables Lenis there. Homepage motion/assets and the Docs tab remain separate.

## Content ownership

[content authoring](content-authoring.md) owns the public publishing gate. [docs/README.md](../README.md) maps internal sources. Product/economy/Era plans remain policies; public Markdown is the reviewed explanation, not an automatic plan export.

## Hosting and checks

main drives Vercel Production; every pull request produces a preview. One GitHub Actions run per pull request gates the merge into main. Unit checks include Docs source/navigation/link/search tests. Browser checks exercise navigation, internal scrolling and accessibility.

References are pinned submodules. Pixl layout/navigation concepts are adapted under its recorded MIT basis; Template/Stardance are reference-only. See [attribution](../source-audit/ATTRIBUTION.md).
