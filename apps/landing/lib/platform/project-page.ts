// Pure rules for the project page: the visitor notice. No database. Journals are optional (as in Pixl), so the page has no
// "journal due" hint.

// The plain line a visitor sees above a project that is not approved yet. Every project is public, drafts included, so the page
// says what stage it is at instead of hiding it. Approved projects (and unknown stages) have no notice.
export function visitorNotice(status: string): string | null {
  switch (status.trim().toLowerCase().replace(/_/g, "-")) {
    case "draft":
      return "This project is a draft. The builder is still setting it up.";
    case "logging":
      return "This project is in progress. The builder is logging work.";
    case "submitted":
    case "in-review":
    case "fraud-review":
    case "second-pass":
      return "This project is waiting for review.";
    case "needs-changes":
      return "A reviewer asked for changes. The builder is working on them.";
    default:
      return null;
  }
}
