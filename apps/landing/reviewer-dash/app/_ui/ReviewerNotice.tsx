// The frame for the two notices the layout can show before anything else: no database, or nothing to sign in to. It carries the
// desk's own tokens (.admin-shell) and no navigation, because nobody has been let in yet.
export default function ReviewerNotice({ title, children }: { title: string; children: string }) {
  return (
    <div className="reviewer-root">
      <div className="admin-shell">
        <main id="main" className="hc-main mx-auto max-w-2xl px-6 py-16">
          <h1 className="hc-heading text-xl">{title}</h1>
          <p className="hc-caption mt-2 text-sm">{children}</p>
        </main>
      </div>
    </div>
  );
}
