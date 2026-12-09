// 몬스터 간이 복제 · 클래스 프리셋(2026-12-09).
// 정본: 데이터센터 「클래스 몬스터 프리셋 추천 (5.5 기준)」. 무기·특성은 이름으로 찾는다.
// 찾는 순서: 근거 몬스터(dnd5e.actors24)의 소유 항목 → dnd5e.monsterfeatures24 → 공통 인간형 몬스터 → 장비(dnd5e.equipment24·dnd5e.items)
// → 월드 아이템 → 월드 NPC의 소유 항목.

export const QUICK_CLONE_PRESETS = Object.freeze([
  { group: '파이터', name: '방패병', weapons: ['Spear', 'Shield', 'Javelin'], features: ['Parry', 'Pack Tactics'], sources: ['Guard', 'Warrior Infantry', 'Gladiator'] },
  { group: '파이터', name: '중갑 기사', weapons: ['Greatsword', 'Heavy Crossbow'], features: ['Brave', 'Parry', 'Leadership'], sources: ['Knight', 'Warrior Veteran'] },
  { group: '파이터', name: '지휘관', weapons: ['Longsword', 'Shield', 'Javelin'], features: ['Aura of Authority', 'Tactical Charge', 'Counterattack'], sources: ['Guard Captain', 'Warrior Commander'] },
  { group: '파이터', name: '총사', weapons: ['Shortsword', 'Pistol'], features: [], sources: ['Zhentilar Soldier'] },
  { group: '로그', name: '첩자', weapons: ['Shortsword', 'Hand Crossbow'], features: ['Cunning Action', 'Sneak Attack'], sources: ['Spy', 'Spy Master'] },
  { group: '로그', name: '암살자', weapons: ['Shortsword', 'Light Crossbow'], features: ['Assassinate', 'Evasion', 'Sneak Attack', 'Cunning Action'], sources: ['Assassin'] },
  { group: '로그', name: '무법자 두목', weapons: ['Scimitar', 'Pistol', 'Dagger'], features: ['Parry', 'Evasion'], sources: ['Bandit Captain', 'Bandit Crime Lord'] },
  { group: '로그', name: '쌍단검', weapons: ['Dagger'], features: ['Uncanny Dodge', 'Withdraw'], sources: ['Bandit Deceiver'] },
  { group: '바바리안', name: '광전사', weapons: ['Greataxe', 'Handaxe'], features: ['Bloodied Frenzy'], sources: ['Berserker'] },
  { group: '바바리안', name: '돌격대장', weapons: ['Greataxe', 'Javelin'], features: ['Bloodied Frenzy', 'Frenzied Rush'], sources: ['Berserker Commander', 'Berserker'] },
  { group: '바바리안', name: '방패 전사', weapons: ['Battleaxe', 'Shield'], features: ['Reckless', 'Unarmored Defense'], sources: [] },
  { group: '팔라딘', name: '성기사', weapons: ['Longsword', 'Shield', 'Javelin'], features: ['Smite', 'Aura of Protection', 'Lay on Hands'], sources: ['Questing Knight'] },
  { group: '팔라딘', name: '성전 대검수', weapons: ['Greatsword', 'Longbow'], features: ['Aura of Bravery'], sources: ['Questing Knight'] },
  { group: '팔라딘', name: '흑기사', weapons: ['Glaive'], features: ['Aura of Dread', 'Oppressive Ray'], sources: ['Zhentilar Paladin of Bane'] },
  { group: '레인저', name: '척후병', weapons: ['Longbow', 'Shortsword'], features: ['Keen Hearing and Sight'], sources: ['Scout'] },
  { group: '레인저', name: '정찰대장', weapons: ['Longbow', 'Shortsword'], features: ['Aim', 'Uncanny Dodge'], sources: ['Scout Captain', 'Scout'] },
  { group: '레인저', name: '사냥꾼', weapons: ['Shortbow', 'Spear', 'Shield'], features: ['Mark', 'Uncanny Dodge'], sources: ['Tharashk Hunter'] },
  { group: '몽크', name: '수련승', weapons: ['Unarmed Strike', 'Dart'], features: ['Unarmored Defense', 'Deflect Attacks'], sources: ['Martial Arts Adept'] },
  { group: '몽크', name: '사범', weapons: ['Unarmed Strike', 'Quarterstaff'], features: ['Stunning Strike', 'Evasion', 'Unarmored Movement'], sources: [] },
  { group: '클레릭', name: '사제', weapons: ['Mace', 'Shield', 'Radiant Flame'], features: ['Divine Aid', 'Divine Eminence'], sources: ['Priest', 'Priest Acolyte'] },
  { group: '클레릭', name: '고위 사제', weapons: ['Radiant Burst'], features: ['Divine Aid'], sources: ['Archpriest'] },
  { group: '클레릭', name: '사신 사제', weapons: ['Soul Blade', 'Necrotic Bolt'], features: [], sources: ['Priest of Osybus', 'Drow Priestess of Lolth'] },
  { group: '위저드', name: '견습 마법사', weapons: ['Arcane Burst'], features: [], sources: ['Mage Apprentice', 'Mage'] },
  { group: '위저드', name: '마법사', weapons: ['Dagger', 'Arcane Burst'], features: ['Protective Magic', 'Misty Step'], sources: ['Mage'] },
  { group: '위저드', name: '학파 대마법사', weapons: ['Quarterstaff', 'Arcane Burst'], features: ['Magic Resistance'], sources: ['Archmage'] },
  { group: '위저드', name: '주문검사', weapons: ['Flail', 'Shield', 'Javelin'], features: ['Defensive Divination', 'Superior Magic Resistance'], sources: ['Spellguard'] },
  { group: '워락', name: '계약 광신도', weapons: ['Pact Blade'], features: ['Spiritual Weapon'], sources: ['Cultist Fanatic'] },
  { group: '워락', name: '악마 숭배자', weapons: ['Battleaxe'], features: ['Hellish Rebuke'], sources: ['Fiend Cultist'] },
  { group: '워락', name: '대사제형 워락', weapons: ['Pact Blade', 'Radiant Ray'], features: [], sources: ['Cultist Hierophant', 'Cultist Fanatic'] },
  { group: '소서러', name: '혈통 소서러', weapons: ['Dagger'], features: ['Quickened Spell', 'Draconic Resilience'], sources: [] },
  { group: '소서러', name: '야생 마법사', weapons: ['Quarterstaff'], features: ['Tides of Chaos', 'Wild Magic Surge'], sources: [] },
  { group: '바드', name: '유랑 악사', weapons: ['Shortsword'], features: ['Uncanny Dodge', 'Taunt'], sources: ['Performer'] },
  { group: '바드', name: '거장', weapons: ['Rapier'], features: ['Bardic Inspiration'], sources: ['Performer Maestro'] },
  { group: '바드', name: '전설 공연자', weapons: ['Bejeweled Baton'], features: ['Warding Charm'], sources: ['Performer Legend'] },
  { group: '드루이드', name: '숲 드루이드', weapons: ['Quarterstaff', 'Verdant Wisp'], features: [], sources: ['Druid'] },
  { group: '드루이드', name: '변신 드루이드', weapons: ['Sickle', 'Shortbow'], features: ['Wild Shape'], sources: [] },
  { group: '아티피서', name: '포병 아티피서', weapons: ['Mace', 'Artillery Strike'], features: [], sources: ['Cannith Artificer'] },
  { group: '아티피서', name: '총기 기술자', weapons: ['Pistol', 'Poisoned Blade'], features: ['Hustle', 'Uncanny Dodge'], sources: ['Boromar Underboss'] },
  { group: '아티피서', name: '연금술사', weapons: ['Dagger', 'Bomb'], features: ['Experimental Elixir'], sources: [] },
]);

// 이름이 같은 공격·특성을 찾을 때 함께 뒤지는 SRD 2024 인간형 몬스터.
const COMMON_SOURCES = Object.freeze([
  'Guard', 'Guard Captain', 'Knight', 'Warrior Infantry', 'Warrior Veteran', 'Gladiator', 'Tough', 'Bandit', 'Bandit Captain',
  'Pirate', 'Spy', 'Assassin', 'Berserker', 'Scout', 'Priest', 'Priest Acolyte', 'Mage', 'Archmage', 'Cultist', 'Cultist Fanatic',
  'Druid', 'Noble',
]);
const MONSTER_PACK = 'dnd5e.actors24';
const FEATURE_PACKS = Object.freeze(['dnd5e.monsterfeatures24']);
const EQUIPMENT_PACKS = Object.freeze(['dnd5e.equipment24', 'dnd5e.items']);

export function presetKey(preset) {
  return `${preset.group}:${preset.name}`;
}

export function findPreset(key) {
  return QUICK_CLONE_PRESETS.find((preset) => presetKey(preset) === key) ?? null;
}

const normalize = (name) => String(name ?? '').trim().toLowerCase();

// 번역 모듈(babele 등)이 이름을 바꿔도 찾도록 원래 이름과 「한글 (English)」 괄호 속 이름도 본다.
export function nameMatches(
  entry,
  wanted,
) {
  const target = normalize(wanted);
  const names = [entry?.name, entry?.flags?.babele?.originalName, entry?.originalName];
  const bracket = String(entry?.name ?? '').match(/\(([^()]+)\)\s*$/);
  if (bracket) names.push(bracket[1]);
  return names.some((name) => name && normalize(name) === target);
}

/** 복제본에 넣을 아이템 자료: 새 문서로 만들도록 _id와 원본 기록을 지운다. */
export function itemCreateData(document) {
  const data = typeof document?.toObject === 'function' ? document.toObject() : structuredClone(document ?? {});
  delete data._id;
  delete data.folder;
  delete data.sort;
  delete data.ownership;
  if (data._stats) data._stats = { compendiumSource: document?.uuid ?? data._stats.compendiumSource ?? null };
  return data;
}

const monsterCache = new Map();

async function monsterItems(name) {
  if (monsterCache.has(name)) return monsterCache.get(name);
  const promise = (async () => {
    const pack = globalThis.game?.packs?.get?.(MONSTER_PACK);
    if (!pack) return [];
    const index = await pack.getIndex();
    const entry = index.find((candidate) => nameMatches(candidate, name));
    if (!entry) return [];
    const actor = await pack.getDocument(entry._id);
    return actor ? Array.from(actor.items) : [];
  })();
  monsterCache.set(name, promise);
  return promise;
}

async function packItem(
  packIds,
  name,
) {
  for (const id of packIds) {
    const pack = globalThis.game?.packs?.get?.(id);
    if (!pack) continue;
    const index = await pack.getIndex();
    const entry = index.find((candidate) => nameMatches(candidate, name));
    if (entry) return pack.getDocument(entry._id);
  }
  return null;
}

async function itemFromMonsters(
  names,
  wanted,
) {
  for (const monster of names) {
    const found = (await monsterItems(monster)).find((item) => nameMatches(item, wanted));
    if (found) return { document: found, from: monster };
  }
  return null;
}

function collection(values) {
  if (!values) return [];
  if (Array.isArray(values)) return values;
  if (typeof values.values === 'function') return Array.from(values.values());
  return Array.from(values);
}

/** 컴펜디움에 없으면 월드 아이템 목록, 그다음 월드 NPC의 소유 항목에서 찾는다(SRD 밖 책의 특성). */
function worldItem(name) {
  const game = globalThis.game;
  const item = collection(game?.items).find((candidate) => nameMatches(candidate, name));
  if (item) return { document: item, from: '월드 아이템' };
  for (const actor of collection(game?.actors)) {
    if (actor?.type !== 'npc') continue;
    const owned = collection(actor.items).find((candidate) => nameMatches(candidate, name));
    if (owned) return { document: owned, from: `월드 · ${actor.name}` };
  }
  return null;
}

/**
 * 프리셋의 무기·특성을 찾는다. 원본 액터에 이미 같은 이름이 있으면 건너뛴다.
 * @returns {{found: object[], missing: string[], existing: string[]}}
 */
export async function resolvePreset(
  preset,
  existingNames = new Set(),
) {
  const found = [];
  const missing = [];
  const existing = [];
  const names = [...new Set([...preset.weapons, ...preset.features])];
  for (const name of names) {
    const isWeapon = preset.weapons.includes(name);
    let result = await itemFromMonsters(preset.sources, name);
    if (!result && !isWeapon) {
      const document = await packItem(FEATURE_PACKS, name);
      if (document) result = { document, from: '몬스터 특성' };
    }
    result ??= await itemFromMonsters(COMMON_SOURCES.filter((monster) => !preset.sources.includes(monster)), name);
    if (!result && isWeapon) {
      const document = await packItem(EQUIPMENT_PACKS, name);
      if (document) result = { document, from: '장비' };
    }
    if (!result) {
      const document = await packItem(FEATURE_PACKS, name);
      if (document) result = { document, from: '몬스터 특성' };
    }
    result ??= worldItem(name);
    if (!result) missing.push(name);
    // 같은 이름이라도 종류가 다르면(예: Shield 주문과 Shield 방패) 다른 항목으로 본다.
    else if (existingNames.has(`${result.document.type}:${normalize(name)}`)) existing.push(name);
    else found.push({ name, from: result.from, document: result.document });
  }
  return { found, missing, existing };
}

/** 이미 가진 항목의 「종류:이름」 모음. 번역 이름의 괄호 속 영문과 원래 이름도 넣는다. */
export function existingItemNames(actor) {
  const items = actor?.items;
  const list = items ? (typeof items.values === 'function' ? Array.from(items.values()) : Array.from(items)) : [];
  const names = new Set();
  for (const item of list) {
    const add = (name) => names.add(`${item.type}:${normalize(name)}`);
    add(item.name);
    const bracket = String(item.name ?? '').match(/\(([^()]+)\)\s*$/);
    if (bracket) add(bracket[1]);
    if (item.flags?.babele?.originalName) add(item.flags.babele.originalName);
  }
  return names;
}
