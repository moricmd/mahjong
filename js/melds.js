// melds.js

// -------------------------------------------------------------------------
// 牌の並び順定義
// -------------------------------------------------------------------------
const suitOrder = {
    man: 0,    // 萬子
    pin: 1,    // 筒子
    sou: 2,    // 索子
    wind: 3,   // 風牌
    dragon: 4  // 三元牌
};
const windOrder = {
    1: 0,  // 東
    2: 1,  // 南
    3: 2,  // 西
    4: 3   // 北
};
const dragonOrder = {
    1: 0,  // 白
    2: 1,  // 發
    3: 2   // 中
};

/**
 * 手牌（配列）を受け取り、ルール通りに並び替えた新しい配列を返す
 */
export function sortTiles(tiles) {
  return [...tiles].sort((a, b) => {
    if (suitOrder[a.suit] !== suitOrder[b.suit]) {
      return suitOrder[a.suit] - suitOrder[b.suit];
    }

    if (a.suit === "man" || a.suit === "pin" || a.suit === "sou") {
      if (a.value !== b.value) return a.value - b.value;
      return (a.red ? 1 : 0) - (b.red ? 1 : 0);
    }

    if (a.suit === "wind") {
      return windOrder[a.value] - windOrder[b.value];
    }

    if (a.suit === "dragon") {
      return dragonOrder[a.value] - dragonOrder[b.value];
    }

    return 0;
  });
}

// -------------------------------------------------------------------------
// 面子分解（バックトラッキング DFS）
// -------------------------------------------------------------------------

/**
 * 手牌を「雀頭」と「4つの面子」に分解する関数
 * @param {Array} tiles - 副露した面子以外の手牌
 * @param {Array} declaredMelds - 既に副露しているリスト
 */
export function decomposeHand(tiles, declaredMelds = []){
  const normMelds = normalizeDeclaredMelds(declaredMelds);
  const openCount = normMelds.length;
  const requiredHandMelds = 4 - openCount;

  if (requiredHandMelds < 0) return null;
  if (tiles.length !== requiredHandMelds * 3 + 2) return null;

  const sorted = sortTiles(tiles);
  const pairCandidates = getUniquePairs(sorted);

  for (const pair of pairCandidates) {
    const rest = removeTiles(sorted, pair, 2);
    const handMelds = dfsDecompose(rest);
    if (handMelds && handMelds.length === requiredHandMelds) {
      return {
        jantou: pair,
        melds: [
          ...handMelds.map((m) => ({ ...m, isOpen: false })),
          ...normMelds
        ]
      };
    }
  }

  return null;
}


function normalizeDeclaredMelds(declaredMelds = []){

  return declaredMelds.map(m => {

    if(m.suit && m.value){
      return { ...m, isOpen: m.isOpen};
    }

    const base = m.tiles[0];
    if(m.type === "pon" || m.type === "daiminkan" || m.type === "shominkan"){

      return {
        type: m.type === "pon" ? "koutsu" : "kan",
        suit: base.suit,
        value: base.value,
        isOpen: true,
        tiles: m.tiles
      };

    }

    if(m.type === "ankan"){

      return {
        type: "kan",
        suit: base.suit,
        value: base.value,
        isOpen: false,
        tiles: m.tiles
      };
    }
    return { ...m, isOpen: m.isOpen };
  });
}

function dfsDecompose(tiles) {
  if (tiles.length === 0) return [];

  const first = tiles[0];

  // 1. 刻子（3枚同じ）を試す
  const sameCount = tiles.filter(t => t.suit === first.suit && t.value === first.value).length;
  if (sameCount >= 3) {
    const rest = removeTiles(tiles, first, 3);
    const result = dfsDecompose(rest);
    if (result) {
      return [{ type: 'koutsu', suit: first.suit, value: first.value }, ...result];
    }
  }

  // 2. 順子（シュンツ）を試す（数牌のみ）
  const t0 = tiles[0];
  if (t0.suit === "man" || t0.suit === "pin" || t0.suit === "sou") {
    const v1 = t0.value;
    const idx2 = tiles.findIndex((t, i) => i > 0 && t.suit === t0.suit && t.value === v1 + 1);
    const idx3 = tiles.findIndex((t, i) => i > 0 && t.suit === t0.suit && t.value === v1 + 2);

    if (idx2 !== -1 && idx3 !== -1) {
      // 安全に3枚の牌を除外する
      const rest = tiles.filter((_, i) => i !== 0 && i !== idx2 && i !== idx3);

      const result = dfsDecompose(rest);
      if (result) {
        return [{ type: "shuntsu", suit: t0.suit, values: [v1, v1+1, v1+2] }, ...result];
      }
    }
  }

  return null;
}

// -------------------------------------------------------------------------
// 補助ユーティリティ関数
// -------------------------------------------------------------------------

function getUniquePairs(tiles) {
  const pairs = [];
  const checked = new Set();

  for (let i = 0; i < tiles.length - 1; i++) {
    const t1 = tiles[i];
    const t2 = tiles[i + 1];
    
    // 同じ種類の牌が2枚以上連続しているか
    if (t1.suit === t2.suit && t1.value === t2.value) {
      const key = `${t1.suit}_${t1.value}`;
      if (!checked.has(key)) {
        checked.add(key);
        pairs.push(t1);
      }
    }
  }
  return pairs;
}

function removeTiles(tiles, target, count) {
  const rest = [...tiles];
  let removed = 0;
  
  for (let i = rest.length - 1; i >= 0; i--) {
    if (rest[i].suit === target.suit && rest[i].value === target.value) {
      rest.splice(i, 1);
      removed++;
      if (removed === count) break;
    }
  }
  return rest;
}

function removeSpecificTiles(tiles, targets) {
  const rest = [...tiles];
  for (const target of targets) {
    const index = rest.findIndex(t => t.suit === target.suit && t.value === target.value);
    if (index !== -1) {
      rest.splice(index, 1);
    }
  }
  return rest;
}