// Menu sample and variant assumptions are documented in catalog.md.
export const bottleHelp =
  'People in this night can share one bottle and keep separate plans. Each pour counts for one person and reduces what’s left for everyone. Undo restores the pour.';
export const bottleCheck = 'Check the size and alcohol strength against the bottle label.';

type Kind = 'Gin' | 'Vodka' | 'Whisky' | 'Tequila' | 'Liqueur' | 'Cognac' | 'Rum' | 'Wine';
function bottle(label: string, kind: Kind, volumeMl = 750, abvPercent = 40, aliases = '') {
  return { label, kind, aliases, volumeMl, abvPercent };
}

// The first group represents frequently listed brands, one example per variant.
export const bottleCatalog = [
  bottle('Uganda Waragi', 'Gin', 750, 40, 'ug uganda waragi premium original'),
  bottle('Jameson Original', 'Whisky', 750, 40, 'irish'),
  bottle('Olmeca Silver', 'Tequila', 1000, 38, 'blanco'),
  bottle('Absolut Vodka', 'Vodka', 1000, 40, 'absolute'),
  bottle('Jack Daniel’s Old No. 7', 'Whisky', 1000, 40, 'jd tennessee'),
  bottle('Johnnie Walker Black Label', 'Whisky', 750, 40, 'jw johnny walker'),
  bottle('Johnnie Walker Double Black', 'Whisky', 1000, 40, 'jw johnny walker'),
  bottle('Smirnoff Red No. 21', 'Vodka', 750, 37.5),
  bottle('Chivas Regal 12', 'Whisky'),
  bottle('The Glenlivet 12', 'Whisky', 700),
  bottle('Hennessy VS', 'Cognac', 700, 40, 'henny'),
  bottle('Baileys Original', 'Liqueur', 1000, 17, 'irish cream'),
  bottle('Cîroc Original', 'Vodka', 1000),
  bottle('Gilbey’s London Dry', 'Gin', 750, 37.5),
  bottle('Gordon’s London Dry', 'Gin', 1000, 37.5),
  bottle('Grey Goose', 'Vodka', 1000, 40, 'gray goose'),
  bottle('Don Julio Blanco', 'Tequila', 700, 38),
  bottle('Don Julio Reposado', 'Tequila', 700, 38),
  bottle('Don Julio Añejo', 'Tequila', 700, 38),
  bottle('Don Julio 1942', 'Tequila', 750, 40, 'anejo'),
  bottle('Olmeca Gold', 'Tequila', 1000, 38),
  bottle('Olmeca Dark Chocolate', 'Liqueur', 750, 20, 'tequila'),
  bottle('Patrón Silver', 'Tequila', 750, 40, 'blanco'),
  bottle('Patrón Reposado', 'Tequila'),
  bottle('Sierra Silver', 'Tequila', 700, 38),
  bottle('Sierra Reposado', 'Tequila', 700, 38, 'gold'),
  bottle('Uganda Waragi Coconut', 'Gin', 750, 37.5, 'ug coconut'),
  bottle('Uganda Waragi Pineapple', 'Gin', 750, 37.5, 'ug pineapple'),
  bottle('Gordon’s Pink', 'Gin', 750, 37.5),
  bottle('Beefeater London Dry', 'Gin', 750),
  bottle('Beefeater Pink', 'Gin', 750, 37.5),
  bottle('Bombay Sapphire', 'Gin', 1000, 47),
  bottle('Hendrick’s', 'Gin', 1000, 41.4),
  bottle('Tanqueray London Dry', 'Gin', 1000, 47.3),
  bottle('Tanqueray No. Ten', 'Gin', 1000, 47.3, 'tanqueray 10'),
  bottle('Tanqueray Flor de Sevilla', 'Gin', 700, 41.3),
  bottle('Absolut Citron', 'Vodka', 1000),
  bottle('Absolut Raspberri', 'Vodka', 1000, 38, 'raspberry'),
  bottle('Absolut Vanilia', 'Vodka', 1000, 38, 'vanilla'),
  bottle('Belvedere', 'Vodka', 1000),
  bottle('Bond 7', 'Whisky', 750, 40, 'bond seven'),
  bottle('Jameson Black Barrel', 'Whisky'),
  bottle('Jack Daniel’s Tennessee Honey', 'Liqueur', 1000, 35, 'whisky jd'),
  bottle('Johnnie Walker Red Label', 'Whisky', 750, 40, 'jw johnny walker'),
  bottle('Johnnie Walker Gold Label Reserve', 'Whisky', 750, 40, 'jw johnny walker'),
  bottle('Johnnie Walker Blue Label', 'Whisky', 750, 40, 'jw johnny walker'),
  bottle('Chivas Regal 18', 'Whisky', 1000),
  bottle('Grant’s Triple Wood', 'Whisky'),
  bottle('The Famous Grouse', 'Whisky'),
  bottle('Jim Beam White', 'Whisky', 1000, 40, 'bourbon'),
  bottle('Glenfiddich 12', 'Whisky', 1000),
  bottle('Glenfiddich 15', 'Whisky', 1000),
  bottle('Glenfiddich 18', 'Whisky'),
  bottle('The Glenlivet Founder’s Reserve', 'Whisky', 700),
  bottle('The Glenlivet 15', 'Whisky', 700),
  bottle('Singleton 12', 'Whisky'),
  bottle('Singleton 15', 'Whisky'),
  bottle('Singleton 18', 'Whisky'),
  bottle('Glenmorangie Original 10', 'Whisky', 1000),
  bottle('Macallan Double Cask 12', 'Whisky', 700),
  bottle('Hennessy VSOP', 'Cognac', 700),
  bottle('Martell VS', 'Cognac', 700),
  bottle('Martell VSOP', 'Cognac', 700),
  bottle('Captain Morgan Spiced Gold', 'Rum', 750, 35),
  bottle('Captain Morgan Black Label', 'Rum'),
  bottle('Bacardí Carta Blanca', 'Rum', 1000, 37.5, 'white'),
  bottle('Bacardí Carta Oro', 'Rum', 1000, 40, 'gold'),
  bottle('Malibu Original', 'Liqueur', 1000, 21, 'coconut rum'),
  bottle('Amarula Cream', 'Liqueur', 750, 17),
  bottle('Jägermeister', 'Liqueur', 1000, 35, 'jaegermeister'),
  bottle('Cointreau', 'Liqueur', 700),
  bottle('Kahlúa Original', 'Liqueur', 700, 16, 'coffee'),
  bottle('Four Cousins Natural Sweet Red', 'Wine', 750, 9),
  bottle('Four Cousins Natural Sweet Rosé', 'Wine', 750, 8),
  bottle('Nederburg Cabernet Sauvignon', 'Wine', 750, 14, 'red'),
  bottle('Nederburg Sauvignon Blanc', 'Wine', 750, 13, 'white'),
] as const;
export type BottlePreset = (typeof bottleCatalog)[number];
export function bottleDefaults(preset: BottlePreset) {
  const wine = preset.kind === 'Wine';
  return {
    label: preset.label,
    category: wine ? ('wine' as const) : ('spirit' as const),
    volumeMl: String(preset.volumeMl),
    abvPercent: String(preset.abvPercent),
    pourMl: wine ? '150' : '30',
  };
}
function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/whiskey/g, 'whisky')
    .replace(/[^a-z0-9]/g, '');
}
export function searchBottles(query: string) {
  const terms = query.trim().split(/\s+/).map(normalize);
  return bottleCatalog.filter((item) => {
    const key = normalize([item.label, item.kind, item.aliases].join(' '));
    return terms.every((term) => key.includes(term));
  });
}
export function bottleDescription(preset: BottlePreset) {
  return `${preset.kind} · ${preset.volumeMl} ml · ${preset.abvPercent}%`;
}
