// rules.js

import { decomposeHand } from "./melds.js";


 // ------------------------------
 // 聴牌判定
 // ------------------------------
export function checkTenpai(hand, melds = []) {
  // テンパイ判定：手牌（13枚）に任意の1枚を足して、和了形になる組み合わせがあるかチェック
  const allTileTypes = [];

  // 聴牌判定ではtypeは使用しないのでnullとしている


  // 数牌
  // 萬子は1, 9のみ
  [1, 9].forEach(v => {
    allTileTypes.push({ suit: "man", value: v, red: false, type: null})
  });

  // 筒子と索子は1 ~ 9
  for(const suit of ["pin", "sou"]){
    for(let v = 1; v <= 9; v++){
      allTileTypes.push({ suit, value: v, red: false, type: null})
    }
  }

  // 字牌 (wind（風牌）: 1 ~ 4, dragon（三元牌）: 1 ~ 3) を生成
  for (let v = 1; v <= 4; v++) {
      allTileTypes.push({ suit: "wind", value: v, red: false, type: null });
  }
  for (let v = 1; v <= 3; v++) {
      allTileTypes.push({ suit: "dragon", value: v, red: false, type: null });
  }

  // 待ち牌の配列
  const waitingTiles = []

  // 各牌を1枚ずつ足してみて、decomposeHandが成功するか試す
  for (const target of allTileTypes) {
    const tempHand = [...hand, target];
    const result = decomposeHand(tempHand, melds);
    if (result !== null) {
    if(!waitingTiles.some(t => t.suit === target.suit && t.value === target.value)){
        waitingTiles.push(target);
      }
    }
  }

  if(waitingTiles.length > 0){
    console.log(`%c[checkTenpai] 待ち牌: ${JSON.stringify(waitingTiles)}`, "color: #4b88c2");
  }

  // 聴牌判定の結果と待ち牌のリストを返す
  return {
    isTenpai: waitingTiles.length > 0,
    waitingTiles: waitingTiles
  };
}


export function isTenpaiNow(game, playerIndex) {
  const p = game.players[playerIndex];
  if(!p) return false;

  const res = checkTenpai(p.hand, p.melds);
  
  p.isTenpai = res.isTenpai;  // watingTilesがあるなら聴牌している
  p.waitingTiles = res.waitingTiles;

  console.log(`%c[isTenpaiNow] 聴牌判定\n\n待ち牌: ${JSON.stringify(p.waitingTiles)}`, "color: #4b88c2")

  return p.isTenpai;
  }


// ----------
// 立直宣言牌の候補を取得
// ----------
export function getRiichiCandidates(game, playerIndex = 0){

  const p = game.players[playerIndex];
  const candidates = []

  if(!p || p.hand.length % 3 !== 2) return candidates;

  for(let i = 0; i < p.hand.length; i++){
    const tempHand = p.hand.filter((_, idx) => idx !== i);
    const res = checkTenpai(tempHand, p.melds);

    if(res.isTenpai){
      candidates.push(p.hand[i]);
    }
  }

  console.log(`%c[getRiichiCandidates] 宣言牌候補: ${JSON.stringify(candidates)}`, "color: #4b88c2");

  return candidates;

}

// -------------------------
// フリテン
// -------------------------

// 捨て牌によるフリテン
export function checkDiscardFuriten(game, playerIndex = 0) {
  const p = game.players[playerIndex];
  if(!p) return false;

  // 見逃しによるフリテンを解除しない
  if(p.isFuriten && (p.furitenType === "riichi" || p.furitenType === "sameTurn")) return;

  const waits = p.waitingTiles;
  const discards = p.discards;

  // テンパイしていないならフリテンなし
  if (!p.isTenpai) {
    p.isFuriten = false;
    p.furitenType = "none";
    return;
  }

  let hasDiscardMatch = false;

  // 捨て牌に待ち牌が含まれているか
  for (const w of waits) {
    const matchedDiscard = discards.find(d => sameTile(d, w));
    
    if (matchedDiscard) {
      hasDiscardMatch = true;
      break;
    }
  }

  // 捨て牌の中に待ち牌があるなら
  if(hasDiscardMatch){
    p.isFuriten = true;
    p.furitenType = "discard";
    console.log(`%c[checkDiscardFuriten] 捨て牌によるフリテン: プレイヤー${playerIndex}`, "color: #4b88c2;");      

  // フリテン解除
  } else {
    p.isFuriten = false;
    p.furitenType = "none";
  }

}



// 待ち牌見逃しのフリテン
export function missedRonFuriten(game, playerIndex){

  const p = game.players[playerIndex];
  if(!p || !p.isTenpai) return;

  if(p.isFuriten && p.furitenType === "discard") return;

  // 立直後の見逃し
  if(p.isRiichi){
    p.isFuriten = true;
    p.furitenType = "riichi";
    console.log(`%c[missedRonFuriten] 立直後の見逃しによるフリテン（プレイヤー${playerIndex}）`, "color: #4b88c2;");
    return;
  }

  // 同巡フリテン
  p.isFuriten = true;
  p.furitenType = "sameTurn";
  console.log(`%c[missedRonFuriten] 同巡フリテン（プレイヤー${playerIndex}）`, "color: #4b88c2;");
}

// ----------
// 同じ種類の牌かを判定
// ----------
export function sameTile(t1, t2, matchRed = false){
  if(!t1 || !t2) return false;

  // 同じ種類であるか
  const isSameKind =  t1.suit === t2.suit
                   && t1.value === t2.value;

  // 第三引数がtrueなら赤ドラかどうかも判定
  if(matchRed){
    return (isSameKind && t1.red === t2.red);
  }

  return isSameKind;
}

/**
 * 自分の風を基準に、対象プレイヤーの画面上の座席位置を返す
 */
export function getSeatPosition(myWind, targetWind) {
  const seatMap = {
    1: { 1: "bottom", 2: "right", 3: "top" },
    2: { 2: "bottom", 3: "right", 1: "left" },
    3: { 3: "bottom", 1: "top", 2: "left" }
  };
  return seatMap[myWind]?.[targetWind] ?? "bottom";
}

// ----------
// ノーテン罰符計算
// ----------
export function calcNotenPenalty(game){
  console.log("%c[calcNotenPenalty] ノーテン罰符計算", "color: #4b88c2;");

  const tenpaiPlayers = game.players
    .map((p, i) => ({ player: p, index: i}))
    .filter(item => item.player.isTenpai === true);

  const tenpaiCount = tenpaiPlayers.length;

  // 全員ノーテン or 聴牌なら点数授受はなし
  if(tenpaiCount === 0 || tenpaiCount === 3){
    console.log(`%c[calcNotenPenalty] ${tenpaiCount === 0 ? "全員ノーテン": "全員聴牌"}のため支払いなし`, "color: #4b88c2;");
    return;
  }

  // 1人聴牌なら聴牌者は+2000点
  if(tenpaiCount === 1){

    game.players.forEach((p, i) => {

      if(p.isTenpai){
        p.score += 2000;
        console.log(`%c[calcNotenPenalty] 聴牌: プレイヤー${i}\n+2000点`, "color: #4b88c2;");
      } else {
        p.score -= 1000;
        console.log(`%c[calcNotenPenalty] ノーテン: プレイヤー${i}\n-1000点`, "color: #4b88c2;");
      }
      
    });
  }

  // 2人聴牌なら聴牌者は+1000点ずつ
  if(tenpaiCount === 2){

    game.players.forEach((p, i) => {
      if(p.isTenpai){
        p.score += 1000;
        console.log(`%c[calcNotenPenalty] 聴牌: プレイヤー${i}\n+1000点`, "color: #4b88c2;");
      } else {
        p.score -= 2000;
        console.log(`%c[calcNotenPenalty] ノーテン: プレイヤー${i}\n-2000点`, "color: #4b88c2;");
      }
      
    });

  }

  this.updateUI();

}


// ----------
// どのプレイヤーから副露したかを判定する
// ----------
export function resolveCallFrom(game, callerIndex){

    // WaitCallになっている牌を取得
    const discarderIndex = game.lastDiscarder;
    const discarder = game.players[discarderIndex];
    const tile = discarder.pendingDiscard.discardTile;

    // 捨て牌エリアにある最後の牌を取得
    const lastIndex = discarder.discards.length - 1;
    const lastDiscard = discarder.discards[lastIndex];  // 捨て牌エリアにある最後の牌

    // （赤かどうかも含め）完全に同じ牌か判定
    if(sameTile(lastDiscard, tile, true)){
      // 捨て牌から削除
      discarder.discards.splice(lastIndex, 1);
      discarder.pendingDiscard = null;
    }

    return {
      tile,
      callerIndex,
      discarderIndex
    }

}


