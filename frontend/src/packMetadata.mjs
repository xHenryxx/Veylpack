const RARITY_DEFINITIONS = [
  { name: "New artwork", short: "NA", order: -1, aliases: ["New Artwork"] },
  { name: "New", short: "N", order: 0, aliases: [] },
  { name: "Common", short: "C", order: 1, aliases: [] },
  { name: "Short Print", short: "SP", order: 2, aliases: [] },
  { name: "N Rarity", short: "NR", order: 3, aliases: ["Normal Rare", "N Rare", "Super Short Print"] },
  { name: "Rare", short: "R", order: 4, aliases: [] },
  { name: "Normal Parallel Rare", short: "NPR", order: 5, aliases: ["Duel Terminal Normal Parallel Rare", "Duel Terminal Normal Rare Parallel Rare"] },
  { name: "Super Rare", short: "S", order: 6, aliases: [] },
  { name: "Rush Rare", short: "RR", order: 7, aliases: [] },
  { name: "Black Rare", short: "BR", order: 8, aliases: [] },
  { name: "Shatterfoil Rare", short: "SH", order: 9, aliases: [] },
  { name: "Starfoil Rare", short: "STF", order: 10, aliases: ["Starfoil"] },
  { name: "Mosaic Rare", short: "MS", order: 11, aliases: [] },
  { name: "Parallel Rare", short: "PR", order: 12, aliases: ["Duel Terminal Rare Parallel Rare"] },
  { name: "Extra Parallel Rare", short: "EPR", order: 13, aliases: [] },
  { name: "Duel Terminal Parallel Rare", short: "DTP", order: 14, aliases: [] },
  { name: "Platinum Rare", short: "PL", order: 15, aliases: [] },
  { name: "Millennium Rare", short: "MLR", order: 16, aliases: [] },
  { name: "Super Parallel Rare", short: "SPR", order: 17, aliases: ["Duel Terminal Super Parallel Rare"] },
  { name: "Ultra Rare", short: "U", order: 18, aliases: [] },
  { name: "Kaiba Corporation Rare", short: "KCR", order: 19, aliases: [] },
  { name: "Ultra Parallel Rare", short: "UPR", order: 20, aliases: ["Duel Terminal Ultra Parallel Rare"] },
  { name: "Holographic Rare", short: "HGR", order: 21, aliases: [] },
  { name: "Gold Rare", short: "G", order: 22, aliases: [] },
  { name: "Premium Gold Rare", short: "PG", order: 23, aliases: [] },
  { name: "Millennium Gold Rare", short: "MG", order: 24, aliases: [] },
  { name: "Gold Secret Rare", short: "GSR", order: 25, aliases: [] },
  { name: "Secret Rare", short: "SR", order: 26, aliases: [] },
  { name: "Secret Parallel Rare", short: "SEP", order: 27, aliases: [] },
  { name: "Prismatic Secret Rare", short: "PS", order: 28, aliases: [] },
  { name: "Platinum Secret Rare", short: "PSR", order: 29, aliases: [] },
  { name: "Extra Secret Rare", short: "ES", order: 30, aliases: ["Ex Secret Rare", "Extra Secret"] },
  { name: "Prismatic Ultimate Rare", short: "PU", order: 31, aliases: [] },
  { name: "Collectors Prismatic Rare", short: "CPR", order: 32, aliases: ["Collector's Prismatic Rare", "Collector’s Prismatic Rare"] },
  { name: "Prismatic Collector’s Rare", short: "PCR", order: 33, aliases: ["Prismatic Collector's Rare"] },
  { name: "Collector’s Rare", short: "CR", order: 34, aliases: ["Collector's Rare", "Collectors Rare"] },
  { name: "Platinum Ultimate Rare", short: "PUR", order: 35, aliases: [] },
  { name: "Ultimate Rare", short: "UR", order: 36, aliases: [] },
  { name: "Over Rush Rare", short: "ORR", order: 37, aliases: [] },
  { name: "Pharaoh’s Rare", short: "PHR", order: 38, aliases: ["Pharaoh's Rare", "Pharaoh Rare", "Ultra Rare (Pharaoh's Rare)"] },
  { name: "Ghost Rare", short: "GR", order: 39, aliases: ["Ghost/Gold Rare"] },
  { name: "Starlight Rare", short: "ST", order: 40, aliases: [] },
  { name: "Quarter Century Secret Rare", short: "QC", order: 41, aliases: ["QCSR", "25th Secret", "25th Secret Rare", "Quarter Century Secret"] },
];

const normalizeRarityKey = (value = "") =>
  String(value)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const RARITY_META_BY_KEY = RARITY_DEFINITIONS.reduce((acc, item) => {
  [item.name, ...(item.aliases || [])].forEach((label) => {
    acc[normalizeRarityKey(label)] = item;
  });
  return acc;
}, {});

const getRarityMeta = (rarity = "") => {
 const meta=RARITY_META_BY_KEY[normalizeRarityKey(rarity)];
 return !meta || meta.order<1 || String(rarity).includes('?') ? RARITY_META_BY_KEY.common : meta;
};

const getRarityOrderValue = (rarity = "") => getRarityMeta(rarity).order;
const getRarityShort = (rarity = "") => getRarityMeta(rarity).short;
const getRarityClassName = (rarity = "") =>
  `rarity-${normalizeRarityKey(getRarityMeta(rarity).name || rarity).replace(/\s+/g, "-")}`;

export {RARITY_DEFINITIONS,normalizeRarityKey,getRarityMeta,getRarityOrderValue,getRarityShort,getRarityClassName};
