const hosts = [
  {name: 'Eugine Micah', slug: 'eugine-micah', colour: 'Royal blue'},
  {name: 'Lucy Ogunde', slug: 'lucy-ogunde', colour: 'Magenta'},
] as const;

const items = [
  {name: 'Hoodie', slug: 'hoodie', category: 'Apparel', description: 'A pullover with a bold front print, designed for direct-to-film printing.'},
  {name: 'T-shirt', slug: 't-shirt', category: 'Apparel', description: 'A short-sleeve tee with a bold front print, designed for direct-to-film printing.'},
  {name: 'Banner', slug: 'banner', category: 'Accessories', description: 'A 60 × 36 cm fabric fan banner with a large, easy-to-read print and eyelets for display.'},
] as const;

// These IDs match the slugs created by the existing Products admin.
const fanMerch = hosts.flatMap(host => items.map(item => ({
  id: `i-love-${host.slug}-${item.slug}`,
  name: `I Love ${host.name} ${item.name}`,
  category: item.category,
  description: item.description,
  colours: ['Black', 'Cream', host.colour],
})));

export type FanMerch = (typeof fanMerch)[number];

const flagFormats = [
  {name: 'Handheld Flag', description: 'A 10 × 15 cm polyester flag on a handheld stick, designed for cheering in the crowd.'},
  {name: 'Large Flag', description: 'A 90 × 150 cm polyester display flag with two eyelets along the reinforced pole edge.'},
  {name: 'Rally Pennant', description: 'A 30 × 76 cm triangular felt pennant with ties for hanging, designed as a keepsake for the fan section.'},
] as const;

const flagTeams = [
  {prefix: 'Urban Gang Tour', colour: 'Magenta'},
  ...hosts.map(host => ({prefix: `I Love ${host.name}`, colour: host.colour})),
];

const flags = flagTeams.flatMap(team => flagFormats.map(format => {
  const name = `${team.prefix} ${format.name}`;
  return {
    id: name.toLowerCase().replaceAll(' ', '-'),
    name,
    category: 'Accessories',
    description: format.description,
    colours: ['Black', 'Cream', team.colour],
  };
}));

export const eventMerch = [...fanMerch, ...flags];
export const findFanMerch = (id: string) => eventMerch.find(item => item.id === id);
