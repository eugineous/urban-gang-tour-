type ReadingStory = {
  href: string;
  headline: string;
  section: string;
  categories?: string[];
  datePublished: string;
  image: string;
};

// The caller supplies the selected edition in publication order.
export function selectReadNext<T extends ReadingStory>(stories: readonly T[], current: {
  href: string; headline: string; section: string; categories?: string[];
}) {
  const tags = new Set([current.section.toLowerCase(), ...(current.categories ?? [])]);
  const normalize = (headline: string) => headline.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const usedTitles = new Set([normalize(current.headline)]);
  const usedLinks = new Set([current.href]);
  const related: T[] = [], latest: T[] = [];
  for (const story of stories) {
    const title = normalize(story.headline);
    if (!story.image || usedLinks.has(story.href) || usedTitles.has(title)) continue;
    usedLinks.add(story.href);
    usedTitles.add(title);
    const matches = [story.section.toLowerCase(), ...(story.categories ?? [])].some(tag => tags.has(tag));
    (matches ? related : latest).push(story);
  }
  // Give the reader two relevant follow-ups and room to discover another desk.
  return [...related.slice(0, 2), ...latest, ...related.slice(2)].slice(0, 3);
}
