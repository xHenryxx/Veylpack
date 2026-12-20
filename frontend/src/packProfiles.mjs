const normalizeName=(s='')=>String(s).toLowerCase().replace(/^\uFEFF/,'').replace(/[“”]/g,'"').replace(/[’‘]/g,"'").replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const parseBoolean=v=>String(v).trim().toLowerCase()==='true';
const parseSettingsFile = (text, sectionName) => {
  const sections = [];
  let current = null;
  const wantedSection = `[${sectionName}]`;

  String(text || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .forEach((rawLine) => {
      const line = rawLine.replace(/^\uFEFF/, "").trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) return;

      if (line.toUpperCase() === wantedSection.toUpperCase()) {
        current = {};
        sections.push(current);
        return;
      }

      if (!current || !line.includes("=")) return;
      const index = line.indexOf("=");
      current[line.slice(0, index).trim()] = line.slice(index + 1).trim();
    });

  return sections;
};

const parseProductPullRates = (text) => {
  const products = parseSettingsFile(text, "PRODUCT");

  return products.reduce((acc, item) => {
    if (!item.name) return acc;

    const pulls = {};
    Object.entries(item).forEach(([key, value]) => {
      if (key.startsWith("pull.")) {
        const rarity = key.replace("pull.", "").trim();
        const rate = Number(value);
        if (rarity && Number.isFinite(rate) && rate > 0) pulls[rarity] = rate;
      }
    });

    const profile = {
      name: item.name.trim(),
      year: Number(item.year) || null,
      type: item.type || "unknown",
      commonsPerPack: Number(item.commonsPerPack ?? 8),
      rareGuaranteed: parseBoolean(item.rareGuaranteed),
      foilExtra: parseBoolean(item.foilExtra),
      source: item.source || "estimated",
      pulls,
    };

    acc[normalizeName(profile.name)] = profile;
    return acc;
  }, {});
};

const getFallbackProfile = (year) => {
  if (year <= 2004) return { source: "fallback_DM", commonsPerPack: 8, rareGuaranteed: false, foilExtra: false, pulls: { "Secret Rare": 0.01, "Ultra Rare": 0.03, "Super Rare": 0.08 } };
  if (year <= 2007) return { source: "fallback_GX", commonsPerPack: 8, rareGuaranteed: true, foilExtra: false, pulls: { "Ultimate Rare": 0.08, "Ultra Rare": 0.06, "Super Rare": 0.12 } };
  if (year <= 2010) return { source: "fallback_5Ds", commonsPerPack: 8, rareGuaranteed: true, foilExtra: false, pulls: { "Ghost Rare": 0.0035, "Secret Rare": 0.0417, "Ultimate Rare": 0.0417, "Ultra Rare": 0.0833, "Super Rare": 0.2 } };
  if (year <= 2013) return { source: "fallback_ZEXAL", commonsPerPack: 8, rareGuaranteed: true, foilExtra: false, pulls: { "Ghost Rare": 0.003, "Secret Rare": 0.05, "Ultimate Rare": 0.035, "Ultra Rare": 0.09, "Super Rare": 0.2 } };
  if (year < 2016) return { source: "fallback_ARC-V", commonsPerPack: 8, rareGuaranteed: true, foilExtra: false, pulls: { "Ghost Rare": 0.002, "Secret Rare": 0.05, "Ultimate Rare": 0.035, "Ultra Rare": 0.09, "Super Rare": 0.2 } };
  if (year < 2020) return { source: "fallback_VRAINS", commonsPerPack: 7, rareGuaranteed: true, foilExtra: true, pulls: { "Secret Rare": 0.06, "Ultra Rare": 0.16, "Super Rare": 0.78 } };
  return { source: "fallback_MODERN", commonsPerPack: 8, rareGuaranteed: false, foilExtra: true, pulls: { "Quarter Century Secret Rare": 0.004, "Starlight Rare": 0.004, "Secret Rare": 0.062, "Ultra Rare": 0.15, "Super Rare": 0.78 } };
};

const getProfileForPack = (setName, year, productProfiles) =>
  productProfiles[normalizeName(setName)] || getFallbackProfile(year);

const isFixedProduct = (profile, setName = "") => {
  const text = `${profile?.type || ""} ${profile?.source || ""} ${setName}`.toLowerCase();
  if(profile?.market==='MD')return false;
  return /\b(starter|structure|deck|preconstructed|fixed|complete)\b/.test(text)&&!/\bdeck (build|construction|custom|modification)|deck[ -]builder/.test(text);
};

export {getFallbackProfile,normalizeName,parseSettingsFile,parseProductPullRates,getProfileForPack,isFixedProduct};

export function productProfile(product,profiles){
 const year=Number(product.tcg_date?.slice(0,4))||profiles[normalizeName(product.set_name)]?.year||2002;
 return {...getProfileForPack(product.set_name,year,profiles),market:product.format||'TCG',catalogOnly:!!product.catalogOnly,mdType:product.mdType,incomplete:!!product.coverage};
}
