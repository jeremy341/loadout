# Shared journal page and its desk control

**Scope.** `/journals/[projectId]/[token]`: one project's journal entries, read-only, for an auditor with no account. Plus "Journal share link" on a ship's Actions tab. No other feature, and no change to how journals are written or edited.

**Page.** The existing focus frame (grid, grain, Display button, one 560px column), `PageHeader` with the project title and one line saying what the page is, then one paper `Panel` per entry, oldest first: date, author's handle (teams only), logged and credited hours, the Markdown body, the photos. No sidebar, topbar or link into the platform. Outside images in Markdown show as links. An empty journal says "No journal entries yet." Every failure is the ordinary not-found page.

**Desk.** A collapsed `Details` like its neighbours: what the link exposes, then "Create link", or the address with "New link" and "Revoke" for owners, both behind a confirm.

**Checks.** Keyboard reaches every link and button; headings run h1 then h2 per entry; nothing overflows at 320px; no motion of its own; axe on both.
