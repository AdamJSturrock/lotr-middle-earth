// The local groves and the streamed atlas divide ownership of roots here.
// All dimensions are world metres, except for the recipe width multipliers.
export const FANGORN_REACH_M = 3800;

// Geometry and its baked views must use the same scale and variant order.
export const FANGORN_SPECIES = [
  { name: 'FangornOak', height: 17.5, widths: [1.92, 1.82], conifer: false },
  { name: 'MethedrasSpruce', height: 23, widths: [1.25, 1.05], conifer: true },
  { name: 'FangornBeech', height: 19, widths: [1.60, 1.49], conifer: false },
];

// Mean colour of the original crowns in linear light. Palettes are absolute
// colours, so a tint is the palette divided by this.
export const RECIPE_TONE = { broadleaf: [.064, .092, .035], conifer: [.023, .068, .042] };

// Grove centres [east, south, half-width] in metres. Both the valley map
// and the planting curves follow the same bends in the foothills.
export const FANGORN_BELTS = {
  northeast: [
    [935, 240, 120], [1140, 8, 155], [1370, -245, 170],
    [1530, -485, 130], [1830, -610, 85],
  ],
  eastPass: [
    [905, 730, 140], [1150, 540, 210], [1370, 270, 235],
    [1620, 160, 210], [1820, 320, 105], [1950, 535, 55],
  ],
  southSpur: [
    [825, 1010, 155], [965, 1270, 155], [1120, 1490, 175],
    [1360, 1570, 130], [1500, 1450, 75],
  ],
  valley: [
    [815, 1920, 110], [800, 1530, 155], [835, 1130, 175],
    [1040, 885, 225], [1340, 920, 200], [1650, 960, 140], [1960, 850, 65],
  ],
  shoulder: [
    [880, 260, 180], [1120, 170, 220], [1390, 100, 190],
    [1480, -65, 175], [1570, -270, 115],
  ],
  bank: [
    [810, 1700, 95], [815, 1350, 165], [815, 945, 125],
    [775, 640, 120], [840, 380, 105], [940, 165, 125], [1120, 60, 70],
  ],
  saddle: [
    [1620, 901, 100], [1940, 958, 146], [2240, 1080, 142],
    [2540, 1140, 134], [2840, 1060, 220], [3120, 885, 240], [3590, 760, 155],
  ],
  shelf: [
    [1550, -240, 190], [1830, -190, 110], [2180, -230, 160],
    [2510, -155, 175], [2810, -335, 270], [3070, -965, 300],
    [3070, -1490, 290], [3040, -2110, 205],
  ],
  oldGrowth: [
    [3130, -2000, 160], [3290, -1490, 310], [3320, -960, 420],
    [3360, -360, 430], [3320, 280, 470], [3460, 920, 235],
  ],
};
