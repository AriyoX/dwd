// Original miniature silhouettes. Only static design tokens enter the SVG.
const shapes = {
  tall: 'M23 12h14v24q0 4 8 8q5 3 5 11v56q0 5-5 5H15q-5 0-5-5V55q0-8 5-11q8-4 8-8Z',
  square: 'M22 12h16v24l14 7v69l-4 4H12l-4-4V43l14-7Z',
  round: 'M22 12h16v22q17 6 17 34v38q0 10-9 10H14q-9 0-9-10V68q0-28 17-34Z',
  flask: 'M22 12h16v30Q64 58 51 108q-2 8-10 8H19q-8 0-10-8Q-4 58 22 42Z',
  short: 'M21 12h18v19Q56 41 56 58v49q0 9-8 9H12q-8 0-8-9V58q0-17 17-27Z',
  slim: 'M24 12h12l1 26q10 6 10 14v60q0 4-5 4H18q-5 0-5-4V52q0-8 10-14Z',
};
type Design = [keyof typeof shapes, string, string, string, string, number];
const designs = new Map<string, Design>([
  ['Uganda Waragi', ['tall', '#b7dbe2', '#fcf7dd', '#143e80', '#1b5499', 0]],
  ['Jameson Original', ['tall', '#195036', '#f3dfb3', '#b02c26', '#a22f26', 0]],
  ['Jack Daniel’s Old No. 7', ['square', '#a35119', '#17151a', '#fff5df', '#1e1818', 0]],
  ['Johnnie Walker Black Label', ['square', '#b8621c', '#211d21', '#ebbe68', '#16151a', -18]],
  ['Johnnie Walker Double Black', ['square', '#464039', '#161923', '#c1c6c9', '#262329', -18]],
  ['Absolut Vodka', ['short', '#cee0e9', '#dce8ef', '#245aa3', '#9aa5ab', 0]],
  ['Smirnoff Red No. 21', ['tall', '#d5e5e7', '#b6232d', '#ffeabe', '#b6232d', 0]],
  ['Chivas Regal 12', ['short', '#bd671c', '#bfa276', '#902325', '#a5282a', 0]],
  ['The Glenlivet 12', ['tall', '#925623', '#e4c998', '#305f65', '#175b60', 0]],
  ['Hennessy VS', ['flask', '#703111', '#f2dbba', '#513025', '#1d1712', 0]],
  ['Baileys Original', ['round', '#241d19', '#342c25', '#bb4930', '#191511', 0]],
  ['Cîroc Original', ['slim', '#bbd3eb', '#f6f7fb', '#1452b5', '#b3b1b5', 0]],
  ['Olmeca Silver', ['square', '#c3d7d4', '#faf8e8', '#395967', '#a6a7a4', 0]],
  ['Gilbey’s London Dry', ['round', '#cfdee2', '#efe8d9', '#d42939', '#db3435', 0]],
  ['Gordon’s London Dry', ['tall', '#b2cead', '#fff1aa', '#a51b28', '#eac847', 0]],
]);
// Distinct label profiles stay recognizable at the picker’s 22-point width.
function labelArt(shape: keyof typeof shapes, paper: string, ink: string, angle: number) {
  if (angle)
    return `<g transform="rotate(${angle} 30 75)">
<rect x="3" y="61" width="54" height="28" fill="${paper}" stroke="${ink}" stroke-width="2"/>
<path d="M11 70h38M17 78h26" stroke="${ink}" stroke-width="3"/></g>`;
  if (shape === 'slim')
    return `<circle cx="30" cy="62" r="10" fill="${ink}" stroke="white"/><path d="M16 80h28M21 86h18" stroke="${ink}" stroke-width="3"/>`;
  if (shape === 'flask')
    return `<path d="M8 65Q30 59 52 65L50 92Q30 98 10 92Z" fill="${paper}"/><path d="M14 76h32M21 83h18" stroke="${ink}" stroke-width="3"/><circle cx="30" cy="55" r="6" fill="#daa64b"/>`;
  return `<rect x="10" y="56" width="40" height="39" rx="${shape === 'round' ? 16 : 3}" fill="${paper}"/>
<rect x="13" y="59" width="34" height="33" rx="${shape === 'round' ? 14 : 2}" fill="none" stroke="${ink}" stroke-opacity=".6"/>
<circle cx="30" cy="67" r="5" fill="${ink}"/>
<path d="M16 78h28M20 85h20" stroke="${ink}" stroke-width="3"/>`;
}
export function bottleIllustration(name: string, fraction = 1) {
  const design = designs.get(name);
  if (!design) return null;
  const [shape, glass, paper, ink, cap, angle] = design;
  const y = 114 - 71 * Math.max(0, Math.min(1, fraction));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="120" viewBox="0 0 60 120">
 <defs><clipPath id="body"><path d="${shapes[shape]}"/></clipPath>
 <linearGradient id="shine" x1="0%" x2="100%" y1="0%" y2="0%">
 <stop stop-color="#000" stop-opacity=".45"/><stop offset=".2" stop-color="#fff" stop-opacity=".38"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".9" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity=".3"/></linearGradient></defs>
 <path d="${shapes[shape]}" fill="#bfced6" stroke="#91999d"/>
 <g clip-path="url(#body)"><rect y="${y}" width="60" height="80" fill="${glass}"/>
 <rect width="60" height="120" fill="url(#shine)"/>
 <rect x="19" y="14" width="22" height="14" fill="${cap}"/>
 <path d="M20 26h20" stroke="#e6c08a" stroke-width="2"/>
 ${labelArt(shape, paper, ink, angle)}
 </g><rect x="20" y="3" width="20" height="13" rx="2" fill="${cap}" stroke="#888" stroke-width=".7"/>
 <path d="M23 6h14" stroke="#fff" stroke-opacity=".45"/></svg>`;
}
