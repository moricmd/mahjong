// action.js

import { judgeYaku } from "./yaku.js";
import { sameTile, getRiichiCandidates, resolveCallFrom } from "./rules.js";
import { removeTilesFromHand } from "./UI.js";


// ----------
// 副露ボタンを押した際の処理（onXX）
// ----------

// ------------------------------
// 立直
// ------------------------------
export function onRiichi(game, playerIndex = 0) {
  const p = game.players[playerIndex];

    if(!canRiichi(game, playerIndex)) {
      console.log("%c[Reject: onRiichi] 立直できない状態", "color: #e44848;");
      return;
    }
    if(p.isRiichi){
      console.log("%c[Reject: onRiichi] すでに立直している", "color: #e44848;");
      return;
    }
    if(!p.isMenzen){
      console.log("%c[Reject: onRiichi] 門前でない", "color: #e44848;");
      return;
    }
    if(p.score < 1000){
      console.log("%c[Reject: onRiichi] 持ち点が1000点未満", "color: #e44848;");
      return;}

  // 立直待ちのフラグ
  p.isWaitingRiichi = true;

}

// 立直キャンセルボタン
export function onCancelRiichi(game, playerIndex = 0){
  const p = game.players[playerIndex];
  
    if(!p){
      console.log("%c[Reject: onCancelRiichi] プレイヤーが存在しない", "color: #e44848;");
      return;
    }
    if(!p.isWaitingRiichi){
      console.log("%c[Reject: onCancelRiichi] 立直待ち状態ではない", "color: #e44848;");
      return;
    }


  // 立直待ちを解除する（宣言牌選択から戻る）
  p.isWaitingRiichi = false;

}

// -------------------------
// ポン
// -------------------------
export function onPon(game, playerIndex, tile) {

  //
  //  相手の捨て牌から刻子（明刻）を作る
  //
  //
  //  ・副露者のターンになり、Discardステートへ移行
  //

  const p = game.players[playerIndex];

  // 副露元のプレイヤーと捨て牌情報を取得
  const resolved = resolveCallFrom(game, playerIndex);
  if(!resolved){
    console.log("%c[Reject: onPon] 副露対象の捨て牌が見つからない", "color: #e44848;");
    return false;
  }
  const { tile: calledTile, discarderIndex } = resolved;

  // 手牌と相手の捨て牌エリアから該当牌を取り出す
  const handTiles = removeTilesFromHand(p, calledTile, 2);

  // 副露エリアに面子を追加
  p.melds.push({
    type: "pon",
    tiles: [...handTiles, calledTile],
    fromIndex: discarderIndex
  });

  game.sortHand(playerIndex);

  // 門前の放棄・一巡限定役のフラグを消去
  p.isMenzen = false;
  game.isFirstTurn = false;
  game.clearIppatsu();

  // 副露者のターンのDiscardまでスキップする
  game.turn = playerIndex;
  game.state = "Discard";

  return true;
}

// ----------
// カン
// ----------
// 保留
export function onKan(game){
  return false;
}

// -------------------------
// 暗槓
// -------------------------
export function onAnkan(game, playerIndex, tile) {

  //
  //  手牌に同種の牌を4枚揃えて槓子にする
  //
  //
  //  ・自分のターン（Discardステート）での副露
  //
  //  ・嶺上牌をツモり、CheckDiscardTileステートに移行（嶺上開花などの判定のため）
  //
  //  ・カンドラは即乗り（カンした瞬間にめくる）
  //

  const p = game.players[playerIndex];

  // 手牌から4枚抜く
  let removed = 0;
  for (let i = 0; i < p.hand.length && removed < 4; i++) {
    if (sameTile(p.hand[i], tile)) {
      p.hand.splice(i, 1);
      i--;
      removed++;
    }
  }

  p.melds.push({
    type: "ankan",
    tiles: [tile, tile, tile, tile]
  });

  // カン情報を記録
  game.totalKanCount++;
  game.calledKanPlayers.add(playerIndex);

  // カンドラをめくる
  p.kanCount++;
  addKanDora(game);

  // 一巡限定役のフラグを消去
  game.isFirstTurn = false;
  game.clearIppatsu();

  // 嶺上牌から1枚ツモる
  if(game.rinshan.length > 0){
    const rinshanTile = game.rinshan.pop();
    p.draw(rinshanTile);
    p.pendingDraw = rinshanTile;
  }

  game.sortHand(playerIndex);

  // 嶺上牌を加えた手牌で可能アクションを判定する
  game.state = "CheckDrawTile";

  return true;

}

// -------------------------
// 大明槓
// -------------------------
export function onDaiminkan(game, playerIndex, tile) {

  //
  //  相手の捨て牌を用いて槓子を作る
  //
  //
  //  ・副露者のターンに切り替わる
  //
  //  ・嶺上牌をツモり、CheckDiscardTileステートに移行
  //
  //  ・カンドラは後乗り（打牌成立後、またはその捨て牌が副露された瞬間）
  //

  const p = game.players[playerIndex];

  // 副露元のプレイヤーと捨て牌情報を取得
  const resolved = resolveCallFrom(game, playerIndex);
  if(!resolved){
    console.log("%c[Reject: onDaiminkan] 副露対象の捨て牌が見つからない", "color: #e44848;");
    return false;
  }
  const { tile: calledTile, discarderIndex } = resolved;

  // 手牌と相手の捨て牌エリアから該当牌を取り出す
  const handTiles = removeTilesFromHand(p, calledTile, 3);

  p.melds.push({
    type: "daiminkan",
    tiles: [...handTiles, calledTile],
    fromIndex: discarderIndex
  });


  // カン情報を記録
  game.totalKanCount++;
  game.calledKanPlayers.add(playerIndex);

  // 門前を放棄・一巡限定役のフラグを消去
  p.isMenzen = false;
  game.isFirstTurn = false;
  game.clearIppatsu();

  // 副露者のターンにする
  game.turn = playerIndex;

  // 嶺上牌から1枚ツモる
  if (game.rinshan.length > 0) {
    const rinshanTile = game.rinshan.pop();
    p.draw(rinshanTile);
    p.pendingDraw = rinshanTile;
  }

  // カンドラをめくるフラグをセットする
  game.pendingKanDora = true;

  // アクション判定
  game.state = "CheckDrawTile";

  return true;

}

// -------------------------
// 小明槓
// -------------------------
export function onShominkan(game, playerIndex, tile) {

    //
    //  ポン済みの面子と同種の所持牌で槓子を作る
    //
    //
    //  ・自分のターンでの副露
    //
    //  ・嶺上牌をツモり、CheckDiscardTileステートに移行
    //
    //  ・カンドラは後乗り
    //
  
    const p = game.players[playerIndex];

    // 既存のポン面子を探す
    const meld = p.melds.find(m => m.type === "pon" && sameTile(m.tiles[0], tile));

    // 手牌から1枚抜く
    const idx = p.hand.findIndex(t => sameTile(t, tile));
    p.hand.splice(idx, 1);

    // ポンだった面子を小明槓に変更
    meld.type = "shominkan";
    meld.tiles.push(tile);


    // カン情報を記録
    game.totalKanCount++;
    game.calledKanPlayers.add(playerIndex);

    // 一巡限定役のフラグを消去
    game.isFirstTurn = false;
    game.clearIppatsu();

    // 副露者のターンにする
    game.turn = playerIndex;

    // 嶺上牌から1枚ツモる
    if (game.rinshan.length > 0) {
      const rinshanTile = game.rinshan.pop();
      p.draw(rinshanTile);
      p.pendingDraw = rinshanTile;
    }

    // カンドラをめくるフラグをセットする
    game.pendingKanDora = true;

    // アクション判定
    game.state = "CheckDiscardTile";

    return true;

  }

  // -------------------------
  // 北抜き
  // -------------------------
export function onNorth(game, playerIndex = 0) {
    const p = game.players[playerIndex];

    // 山から北を探して1枚取る
    const index = p.hand.findIndex(t => t.suit === "wind" && t.value === 4);
    if (index < 0){
      console.log("%c[Reject: onNorth] 北が手牌にない", "color: #e44848;");
      return;
    }
    p.hand.splice(index, 1);

    // 北抜きした回数を記録
    p.northCount++;

    // 嶺上牌から1枚ツモる
  if (game.rinshan.length > 0) {
    const rinshanTile = game.rinshan.pop();
    p.draw(rinshanTile);
  }

    // 一発と副露が入らない条件を無効にする
    game.isFirstTurn = false;
    game.clearIppatsu();

    game.state = "CheckDrawTile";

    }

  // -------------------------
  // カンドラ追加（仮実装）
  // -------------------------
export function addKanDora(game) {
  if (game.openDoraCount < game.doraIndicators.length) {
    game.openDoraCount++;  // 左から順に公開枚数を増やすだけ
  }
}






// ----------
// 副露できるかを判定（canXX）
// ----------

// 立直
export function canRiichi(game, playerIndex = 0) {
  const p = game.players[playerIndex];
  if (!p) return false;

  // 基本条件のチェック
  if (game.turn !== playerIndex){
    console.log("%c[Reject: canRiichi] 自分の手番でない", "color: #e44848");
    return false;
  }

  if(!p.isMenzen){
    console.log("%c[Reject: canRiichi] 面前でない", "color: #e44848;");
    return false;
  }
  if(p.isRiichi){
    console.log("%c[Reject: canRiichi] すでに立直している", "color: #e44848;");
    return false;
  }
  if(p.score < 1000){
    console.log("%c[Reject: canRiichi] 持ち点が1000点未満", "color: #e44848;");
    return false;
  }

  if ((game.wall.length - game.wallIndex) < 4){
    console.log("%c[Reject: canRiichi] 次のツモ番がない", "color: #e44848;");
    return false;
  }
  // 手牌が3の倍数 + 2（雀頭）でない場合はリーチ不可
  if (p.hand.length % 3 !== 2){
    console.log(`%c[Reject: canRiichi] 手牌が揃っていない: 現在の手牌は${p.hand.length}枚`, "color: #e44848;");
    return false;
  }

  const candidates = getRiichiCandidates(game, playerIndex);
  return candidates.length > 0;

}

// ツモ
export function canTsumo(game, playerIndex = 0) {
  const p = game.players[playerIndex];

  const doraIndicators = game.doraIndicators;
  const uraIndicators = game.uraIndicators;
  const openDoraCount = game.openDoraCount;

  if (!p) return false;

  const lastTile = p.hand[p.hand.length - 1];  // 手牌の末尾（ツモ牌）
  if (!lastTile) return false;

  if (!p.waitingTiles || !p.waitingTiles.some(t => t.suit === lastTile.suit && t.value === lastTile.value)){
    return false;
  }

  console.log("==ツモ時の手牌==");
  console.log("手牌:", JSON.stringify(p.hand));
  console.log("ツモ牌:", JSON.stringify(lastTile));
  console.log("待ち牌:", JSON.stringify(p.waitingTiles));

  if (!p.waitingTiles){
    console.log("聴牌してない");
    return false;
  }

  const isMatch = p.waitingTiles.some(t => t.suit === lastTile.suit && t.value === lastTile.value);
  console.log("ツモ牌が待ち牌にあるか", isMatch);

  const openDora = doraIndicators.slice(0, openDoraCount);
  const uraDora = p.isRiichi ? uraIndicators.slice(0, openDoraCount) : [];

  const result = judgeYaku(
    p,
    p.hand,
    lastTile,
    true,   // isTsumo
    game.playerWind,
    1,
    openDora,
    uraDora,
    game.wallIndex >= game.wall.length
  );

  console.log("役判定結果", result);
  return result.han > 0;
}


// ----------
// ロン
// ----------
export function canRon(game, playerIndex) {
  if (game.state !== "CheckRon"){
    console.log("%c[Reject: canRon] ロンできるタイミングではない", "color: #e44848;");
    return false;
  }

  const p = game.players[playerIndex];

  if(!p){
    console.log(`%c[Reject: canRon] プレイヤーが存在しない: プレイヤー${playerIndex}`, "color: #e44848;");
    return false;
  }

  // フリテンでなければロンが可能
  console.log(`%c[canRon] ${p.isFuriten ? "フリテンである" : "ロン和了できる"}`, "color: #4b88c2;");
  return !p.isFuriten;

}


// ----------
// 相手の捨て牌に対する副露（ポン・大明槓）
// ----------
export function canCallForOpponent(game, playerIndex){

  // 判定結果をまとめたオブジェクト
  const result = {
    canPon: false,        // ポンできるか
    canDaiminkan: false,  // 大明槓できるか
    tile: null            // 対象となる牌種
  };

  // CheckDiscardTile時に判定する
  if(game.state !== "CheckDiscardTile"){
    console.log("%c[Reject: canCallForOpponent] 副露可能なタイミングではない", "color: #e44848;");
    return result;
  }

  const p = game.players[playerIndex];
  if(!p){
    console.log(`%c[Reject: canCallForOpponent] プレイヤーが存在しない: プレイヤー${playerIndex}`, "color: #e44848;");
    return result;
  }


  const discardPlayer = game.players[game.lastDiscarder];
  const pending = discardPlayer.pendingDiscard;
  if(!pending || !pending.discardTile){
    console.log("%c[Reject: canCallForOpponent] 捨て牌情報がセットされていない", "color: #e44848;");
    return result;
  }

  // ターンプレイヤーに対しては判定しない
  if(pending.discarderIndex === playerIndex){
    console.log(`%c[canCallForOpponent] プレイヤー${playerIndex}: ターンプレイヤーである`, "color: #4b88c2;");
    return result;
  }

  // 捨て牌と同種の牌が手牌に何枚あるかを調べる
  const tile = pending.discardTile;
  console.log("判定対象のhand:", p.hand, "捨て牌:", tile);
  const matchedCount = p.hand.filter(t => sameTile(t, tile)).length;


  // 2枚以上ならポン、3枚あるならカンが可能
  result.canPon = matchedCount >= 2;
  result.canDaiminkan = matchedCount >= 3;

  // 5回目のカンはできない
  //
  //  ・これがtrueになるのは、単一プレイヤーが4回カンした場合である
  //  　（複数プレイヤーで4回のカンを行うと四槓散了になるため）
  //
  if(game.totalKanCount >= 4){
    result.canDaiminkan = false;
  }

  if(result.canPon || result.canDaiminkan){
    result.tile = tile;
  }

  console.log(`%c[canCallForOpponent] 捨て牌: ${JSON.stringify(tile)}\nプレイヤー${playerIndex}の手牌に${matchedCount}枚ある`, "color: #4b88c2;");
  return result;
}


// ----------
// 自分の手番中の副露（暗槓・小明槓）
// ----------
export function canCallForMe(game, playerIndex){

  const result = {
    canKan: false,
    candidates: []
  };

  if(game.state !== "CheckDrawTile"){
    console.log("%c[Reject: canCallForMe] 副露できるタイミングではない", "color: #e44848;");
    return result;
  }

  const p = game.players[playerIndex];
  if (!p) {
    console.log(`%c[Reject: canCallForMe] プレイヤーが存在しない: プレイヤー${playerIndex}`, "color: #e44848;");
    return result;
  }

  // 暗槓候補牌
  const seenAnkan = [];
  for(const t of p.hand){

    // すでに候補牌となった牌と同種の牌はこれ以上判定しない
    if(seenAnkan.some(s => sameTile(s, t))) continue;

    // 同種の牌が手牌に何枚含まれているか調べる
    const count = p.hand.filter(x => sameTile(x, t)).length;

    if(count >= 4){  // 4枚あるなら暗槓候補牌である
      seenAnkan.push(t);
      result.candidates.push({ type: "ankan", tile: t });
    }
  }


  // 小明槓候補牌
  for(const meld of p.melds){

    // ポンでない副露面子は判定しない
    if(meld.type !== "pon") continue;

    // ポンした面子と同種の牌が手牌にあるか調べる
    // （baseTileは牌種を比較するために面子の代表牌として0番目の牌オブジェクトを取得）
    const baseTile = meld.tiles[0];
    const matchedTile = p.hand.filter(t => sameTile(t, baseTile));

    if(matchedTile.length > 0){  // 同種の牌があるなら小明槓候補牌である
      for(const t of matchedTile){
        result.candidates.push({ type: "shominkan", tile: t });
      }
    }
  }

  // 候補牌があるならカンが可能
  result.canKan = result.candidates.length > 0;

  // 5回目のカンはできない
  if(game.totalKanCount >= 4){
    result.canKan = false;
  }

  console.log(`%c[canCallForMe] プレイヤー${playerIndex}: ${result.canKan ? `カン可能\n宣言牌: ${result.candidates}` : "カンできない"}`, "color: #4b88c2;");
  return result;

}



/*
// カン
export function canKan(game, playerIndex) {

    const p = game.players[playerIndex];

    // カン判定結果をまとめたオブジェクト
    const result = {
        canCallKan: false,  // カン可能か
        candidates: []      // カン候補牌とそのタイプ
    };

    // ----------
    // 相手のターン中のカン
    // ----------
    if (game.state === "WaitCall") {

        // ----------
        // 大明槓
        // ----------
        const pending = p.pendingDiscard;
        if(!pending){
            console.log("%c[Reject: canKan] 捨て牌情報がセットされていない", "color: #e44848;");
            return result;
        }

        // ターンプレイヤーなら先の処理を行わない
        if(pending.discarder === playerIndex){
            console.log(`%c[canKan] （大明槓）プレイヤー${playerIndex}: 自分のターンである`, "color: #4b88c2;");
            return result;
        }

        // 捨て牌と同種の牌が自分の手牌に何枚あるか調べる
        const tile = pending.discardTile;
        const count = p.hand.filter(t => sameTile(t, tile));
        console.log(`%c[canKan] （大明槓）捨て牌: ${JSON.stringify(tile)}\nプレイヤー${playerIndex}の手牌に${count}枚ある`, "color: #4b88c2;");

        // 捨て牌と同種の牌が3枚あるなら大明槓できる
        if(count >= 3){
            result.candidates.push({ type: "daiminkan", tile });
        }

        result.canCallKan = result.candidates.length > 0;

        console.log(`%c[canKan] （大明槓）プレイヤー${playerIndex}は${ result.canCallKan ? "大明槓できる" : "大明槓できない"}`);
        return result;


    // ----------
    // 自分のターン中のカン（暗槓・小明槓）
    // ----------
    } else {

        const isMyTurn = game.turn === playerIndex && game.state === "CheckDrawTile";

        if (!isMyTurn){
            console.log(`%c[Reject: canKan] （暗槓・小明槓）プレイヤー${playerIndex}: 自分のターンではない`, "color: #e44848;");
            return result;
        }


        // ----------
        // 暗槓
        // ----------
        const seenAnkan = [];  // 暗槓候補牌の配列
        for(const t of p.hand){

            // 候補牌と同種の牌はこれ以上判定しない
            if(seenAnkan.some(s => sameTile(s, t))) continue;

            // 手牌に同じ種類の牌が何枚あるか調べる
            const count = p.hand.filter(x => sameTile(x, t)).length;

            // 4枚あるなら暗槓できる
            if(count >= 4){
                seenAnkan.push(t);
                result.candidates.push({ type: "ankan", tile: t });
            }
        }



        // ----------
        // 小明槓
        // ----------
        for(const meld of p.melds){

            // ポン以外の副露した面子は判定しない
            if(meld.type !== "pon") continue;

            // ポンした面子と同じ種類の牌が手牌に存在するか調べる
            // （baseTileは牌の種類を比較するため面子の代表牌とする）
            const baseTile = meld.tiles[0];
            const matchedTile = p.hand.find(t => sameTile(t, baseTile));

            // 同種の牌が存在すれば小明槓できる
            if(matchedTile){
                result.candidates.push({ type: "shominkan", tile: matchedTile });
            }
        }

        result.canCallKan = result.candidates.length > 0;
        console.log(`%c[canKan] プレイヤー${playerIndex}は${result.canCallKan ? `カンできる\n候補牌: ${JSON.stringify(result.candidates)}` : "カンできない"}`, "color: #4b88c2;");
        return result;

    }
}

*/


// 北抜き
export function canNorth(game, playerIndex) {
  const p = game.players[playerIndex];

  if(!p){
    console.log(`%c[Reject: canNorth] プレイヤーが存在しない: プレイヤー${playerIndex}`, "color: #e44848");
    return false;
  }
    // 手牌に北があるか
    return p.hand.some(t => t.suit === "wind" && t.value === 4);
}

