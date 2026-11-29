// The carte a fresh till starts with, so the order screen is usable on day one.
// Prices in paise. Replace it from the Menu screen; nothing reads this after the
// first run.

const d = (id, name, cat, course, station, rs, halfRs = null, mods = [], [diet, code, favorite] = []) => ({
  id, name, group: station === 'BAR' ? 'Bar' : 'Food', cat, course, station, diet, code, favorite: !!favorite,
  pricePaise: rs * 100, halfPricePaise: halfRs ? halfRs * 100 : null, variations: [], addonGroups: [], askPrice: false,
  mods: mods.map(([n, r]) => ({ name: n, paise: r * 100 })), out: false, archived: false,
});
const spice = [['Mild', 0], ['Extra spicy', 0]];

export const STARTER_CARTE = [
  d('m1', 'Galouti kebab', 'Kebabs', 'Starters', 'TANDOOR', 695, null, [['Extra ulte tawa paratha', 60]], ['nonveg', 'gk', 1]),
  d('m2', 'Tandoori jhinga', 'Kebabs', 'Starters', 'TANDOOR', 1250, null, [], ['nonveg', 'tj']),
  d('m3', 'Dahi ke kebab', 'Kebabs', 'Starters', 'TANDOOR', 545, null, [], ['veg', 'dk']),
  d('m4', 'Murgh malai tikka', 'Kebabs', 'Starters', 'TANDOOR', 645, 375, spice, ['nonveg', 'mmt']),
  d('m5', 'Dal Saba', 'Curries', 'Mains', 'KITCHEN', 495, 295, [], ['veg', 'ds', 1]),
  d('m6', 'Nalli nihari', 'Curries', 'Mains', 'KITCHEN', 1150, null, spice, ['nonveg', 'nn']),
  d('m7', 'Paneer khurchan', 'Curries', 'Mains', 'KITCHEN', 625, 375, spice, ['veg', 'pk']),
  d('m8', 'Lamb dum biryani', 'Rice', 'Mains', 'KITCHEN', 895, 525, [['Extra raita', 75]], ['nonveg', 'ldb', 1]),
  d('m9', 'Butter naan', 'Breads', 'Mains', 'TANDOOR', 125, null, [], ['veg', 'bn']),
  d('m10', 'Shahi tukda', 'Desserts', 'Desserts', 'KITCHEN', 395, null, [], ['veg', 'st']),
  d('m11', 'Kesar phirni', 'Desserts', 'Desserts', 'KITCHEN', 345, null, [], ['veg', 'kp']),
  d('m12', 'Fresh lime soda', 'Drinks', 'Drinks', 'BAR', 195, null, [['Sweet', 0], ['Salted', 0]], ['veg', 'fls']),
  d('m13', 'Masala chaas', 'Drinks', 'Drinks', 'BAR', 175, null, [], ['veg', 'mc']),
];
