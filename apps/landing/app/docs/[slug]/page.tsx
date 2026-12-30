import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DocsDocument } from "../DocsDocument";
import { docsAliases } from "../docs-data";
import { getDocs } from '../docs-source';
import { docsViewer } from "../docs-viewer";
import { siteConfig } from "../../site-config";

// Not force-static: the layout reads the session to choose the platform frame or the public one.
export const dynamicParams = false;

// Own keys only: "constructor" and the other names every object inherits are not old addresses.
const aliasFor = (slug: string) => (Object.hasOwn(docsAliases, slug) ? docsAliases[slug] : undefined);

export function generateStaticParams() {
  return getDocs().map((item) => ({ slug: item.slug })).concat(Object.keys(docsAliases).map((slug) => ({ slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getDocs().find((entry) => entry.slug === (aliasFor(slug) ?? slug));
  const title = "LOADOUT Docs: " + (item?.label ?? "Document");
  return {
    title,
    description: item?.description,
    alternates: item && siteConfig.origin ? { canonical: `/docs/${item.slug}` } : undefined,
    openGraph: item ? {
      title,
      description: item.description,
      url: siteConfig.origin ? `${siteConfig.origin}/docs/${item.slug}` : undefined,
      type: "article",
      siteName: "LOADOUT",
    } : undefined,
  };
}

export default async function DocsSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const moved = aliasFor(slug);
  if (moved) redirect("/docs/" + moved);
  const pages = getDocs();
  const index = pages.findIndex((item) => item.slug === slug);
  if (index < 0) notFound();
  const embedded = (await docsViewer()) !== null;
  return <DocsDocument page={pages[index]} previous={pages[index - 1]} next={pages[index + 1]} embedded={embedded} />;
}
