import { PageSkeleton } from "@/app/_components/platform/PageSkeleton";

// In a (list) folder with its page, not one level up: a loading file above the pages for one record would turn their 404 into a 200.
export default function CommunityLoading() {
  return <PageSkeleton label="Loading Community" blocks={3} />;
}
