import {merchProducts as historicalProducts, type MerchProduct} from './color-blast';
import {findFanMerch} from './fan-merch';

export const OFFICIAL_MERCH_LOGO = '/uploads/URBAN%20GANG%20TOUR%20OFFICIAL%20LOGO.png';

type OfficialDesign = {colours: readonly string[]; description: string};

// First colour is the design default. Purchase options come from the live catalogue.
const designs: Readonly<Partial<Record<string, OfficialDesign>>> = {
  'ugt-oversized-tee': {colours: ['Black', 'White', 'Royal blue', 'Hot pink', 'Lime green', 'Purple', 'Cream', 'Red', 'Charcoal', 'Yellow', 'Orange'], description: 'A relaxed, drop-shoulder tee with the full-colour Urban Gang Tour logo across the chest.'},
  'ugt-baby-tee': {colours: ['Black', 'White', 'Cream'], description: 'A fitted, cropped tee with the official Urban Gang Tour print centred on the chest.'},
  'ugt-crewneck': {colours: ['Black', 'Cream', 'Charcoal'], description: 'A relaxed crewneck with a centred Urban Gang Tour chest print and ribbed cuffs and hem.'},
  'ugt-hoodie': {colours: ['Black', 'Cream', 'Charcoal'], description: 'A pullover with the official Urban Gang Tour logo above the kangaroo pocket.'},
  'ugt-jersey': {colours: ['Black', 'White', 'Royal blue'], description: 'A V-neck sports jersey with the official Urban Gang Tour logo across the chest.'},
  'ugt-gym-sack': {colours: ['Black', 'White'], description: 'A drawstring carry sack with the official Urban Gang Tour logo on the front.'},
  'ugt-snapback': {colours: ['Black', 'White'], description: 'An adjustable, flat-brim snapback with the official Urban Gang Tour logo centred on the front panel.'},
  'ugt-bucket-hat': {colours: ['Black', 'Cream'], description: 'A soft-brim bucket hat with the Urban Gang Tour logo on the front.'},
  'ugt-beanie': {colours: ['Black', 'Cream', 'Charcoal'], description: 'A rib-knit beanie with the Urban Gang Tour logo on the fold-up cuff.'},
  'ugt-crossbody': {colours: ['Black', 'Royal blue'], description: 'A zip crossbody bag with an adjustable strap and the Urban Gang Tour logo on the front pocket.'},
  'ugt-tote': {colours: ['Black', 'Cream'], description: 'A long-handle tote with a centred Urban Gang Tour print.'},
  'ugt-bottle': {colours: ['Black', 'White'], description: 'A 500 ml screw-cap bottle with the official Urban Gang Tour logo on the body.'},
  'ugt-bandana': {colours: ['Black', 'Cream'], description: 'A square bandana with the full-colour Urban Gang Tour logo at the centre.'},
  'ugt-pin-badge': {colours: ['Official logo', 'Magenta edition'], description: 'A round 58 mm pin with the full-colour Urban Gang Tour logo.'},
  'ugt-keychain': {colours: ['Clear acrylic', 'Smoke acrylic'], description: 'A clear acrylic charm with the official Urban Gang Tour logo and a metal split ring.'},
  'ugt-bookmark': {colours: ['Official logo', 'Magenta edition'], description: 'A slim bookmark with the official Urban Gang Tour logo.'},
  'ugt-notepad': {colours: ['Official logo', 'Magenta edition'], description: 'A top-bound A6 notepad with the Urban Gang Tour logo on the cover and plain pages inside.'},
  'ugt-poster': {colours: ['Official logo', 'Magenta edition'], description: 'An A3 portrait print featuring the official Urban Gang Tour logo.'},
  'ugt-photocards': {colours: ['Founders pack', 'Magenta edition'], description: 'Four collector cards featuring Eugine and Lucy, with the official Urban Gang Tour logo on the backs.'},
  'ugt-stickers': {colours: ['Official logo', 'Magenta edition'], description: 'An A5 sheet of four official Urban Gang Tour logo stickers.'},
  'ugt-hand-fan': {colours: ['Official logo', 'Cream & magenta'], description: 'A rigid paddle fan with a wood handle and the official Urban Gang Tour logo.'},
  'ugt-wristbands': {colours: ['Black + White', 'Magenta & charcoal'], description: 'Two woven wristbands, each with the official Urban Gang Tour logo.'},
  'ugt-lanyard': {colours: ['Black', 'Royal blue'], description: 'A lanyard with a clip and a card insert featuring the official Urban Gang Tour logo.'},
};

export function getOfficialMerchDesign(id: string) {
  return Object.hasOwn(designs, id) ? designs[id] : findFanMerch(id);
}

export function merchVariantColour(label?: string) {
  return label?.split(' / ', 1)[0].trim() || '';
}

export function getOfficialMerchImage(id: string, colour?: string) {
  const design = getOfficialMerchDesign(id);
  if (!design) return undefined;
  const match = design.colours.find(option => option.toLowerCase() === colour?.toLowerCase());
  if (colour && !match) return undefined;
  const selected = match ?? design.colours[0];
  const slug = selected.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {src: `/merch/official/${id.replace(/^ugt-/, '')}/${slug}.webp`, colour: selected};
}

export function getOfficialMerchCover(id: string, variantLabels: readonly string[]) {
  for (const label of variantLabels) {
    const image = getOfficialMerchImage(id, merchVariantColour(label));
    if (image) return image;
  }
  return getOfficialMerchImage(id);
}

export const retiredColorBlastIds: readonly string[] = historicalProducts.map(product => product.id);

export function isRetiredColorBlastProduct(id: string) {
  return retiredColorBlastIds.includes(id);
}

export function officialMerchVariantLabel(label: string) {
  return label.startsWith('Original artwork / ') ? label.replace('Original artwork', 'Official logo') : label;
}

export const officialMerchProducts: MerchProduct[] = historicalProducts.flatMap(previous => {
  const id = previous.id.replace(/^cb-/, 'ugt-');
  const design = getOfficialMerchDesign(id);
  const cover = getOfficialMerchImage(id);
  if (!design || !cover) return [];
  return [{
    ...previous,
    id,
    name: previous.name.replace(/^Color Blast /, 'UGT '),
    description: design.description,
    image: cover.src,
    colorNames: previous.colorNames.map(colour => colour === 'Original artwork' ? 'Official logo' : colour),
    details: previous.details.filter(detail => !/artwork|front print|original (cover|design)/i.test(detail)),
    variants: previous.variants.map(option => ({
      ...option,
      sku: option.sku.replace(/^UGT-CB-/, 'UGT-LOGO-'),
      label: officialMerchVariantLabel(option.label),
    })),
  }];
});

export const getOfficialMerchProduct = (id: string) => officialMerchProducts.find(product => product.id === id);
