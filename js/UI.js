// ui.js

import { tileToImage } from "./tiles.js";
import { sameTile, getSeatPosition } from "./rules.js";


// ----------
// 画面切り替え
// ----------
export function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => (s.style.display = "none"));
  document.getElementById(id).style.display = "flex";
}


// -------------------------
// 牌画像を作る
// -------------------------

// 表面
export function createTileImg(tile) {
  const img = document.createElement("img");
  img.src = tileToImage(tile);
  img.className = "tile";
  return img;
}

// 裏面
export function createBackImg() {
  const img = document.createElement("img");
  img.src = "img/back.png";
  img.className = "tile";
  return img;
}



// -------------------------
// ドラ表示
// -------------------------
export function renderDoraIndicators(doraIndicators, openCount) {
  const area = document.getElementById("dora-indicators");
  if (!area) return;

  area.innerHTML = ""; // 一旦クリア

  for (let i = 0; i < doraIndicators.length; i++) {
    const img = document.createElement("img");

    if (i < openCount) {
      // 公開されているドラ（表）
      img.src = tileToImage(doraIndicators[i]);
    } else {
      // 未公開のドラ（裏）
      img.src = "img/back.png";
    }

    img.className = "tile dora-tile";
    area.appendChild(img);
  }
}



// -------------------------
// 手牌表示（プレイヤー）
// -------------------------
export function renderPlayerHand(player, onClick, autoSort, candidates = null) {
  const area = document.getElementById("player-hand");

  area.classList.remove("hand-top", "hand-right", "hand-bottom", "hand-left");

  // 座り順に応じて位置クラスを付与
  area.classList.add(`hand-${player.position}`);

  area.innerHTML = "";

  player.hand.forEach((tile, index) => {
    const img = document.createElement("img");
    img.src = tileToImage(tile);
    img.className = "tile";

    // 手牌から立直宣言牌に含まれている牌を抽出
    const isCandidates = candidates && candidates.some(c =>
      c.suit === tile.suit && c.value === tile.value
    );

    // 立直待ちの時に打牌できない牌を暗くする
    const isInvalid = player.isWaitingRiichi && candidates && !isCandidates;
    if(isInvalid){
      img.classList.add("disabled");
    }

    if (!player.isCPU) {
      img.onclick = () => {
        // 立直時、宣言牌候補以外は打牌できない
        if(isInvalid) return;

        // 牌要素は毎回作り直すため、drawn-tileのremoveはしない

        // 保留: 自動整理をOFFにして打牌すると打牌できない
        onClick(index);
      };
    }

    area.appendChild(img);

  });

  // 手牌の末尾（ツモ牌）と手牌の間隔をあける
  if(player.hasDrawnTile){
    const tiles = [...area.querySelectorAll(".tile")];  // エラー対策で、一度配列に変換する
    const lastTile = tiles.at(-1);
    lastTile.classList.add("drawn-tile");
  }
}





// -------------------------
// 相手の手牌表示
// -------------------------
export function renderOpponentHand(player) {
  const area = document.getElementById(`opponent${player.relativeIndex}-hand`);

  if (!area) {
    console.log(`[Reject: renderOpponenthand] プレイヤー${player.relativeIndex}の手牌領域が存在しない`, "color: #e44848;");
    return;
  }

  area.classList.remove("hand-top", "hand-right", "hand-bottom", "hand-left");
  area.classList.add(`hand-${player.position}`);

  area.innerHTML = "";

  for (let i = 0; i < player.hand.length; i++) {
    const img = document.createElement("img");
    img.src = "img/back.png";
    img.className = "tile";
    area.appendChild(img);
  }

  // 手牌の末尾（ツモ牌）を手牌から少し離す
  if (player.hasDrawnTile) {
    const tiles = [...area.querySelectorAll(".tile")];
    const lastTile = tiles.at(-1);
      lastTile.classList.add("drawn-tile");
    }
}






// -------------------------
// 捨て牌表示
// -------------------------
export function renderDiscards(playerIndex, discards, position) {
  const area = document.getElementById(`${position === "bottom" ? "player-discard" : `opponent${playerIndex}-discard`}`);
  area.className = `discard-area${position !== "bottom" ? " opponent" : ""}`;

  area.classList.add(`discard-${position}`);

  area.innerHTML = "";
  discards.forEach(tile => {
    const img = document.createElement("img");
    img.src = tileToImage(tile);
    img.className = "tile";
    area.appendChild(img);
  });
}

// ----------
// 副露時に手牌から該当牌を削除
// ----------
/**
 * @param { Player } player - 副露を宣言したプレイヤー
 * @param { Object } tile - 副露を宣言した牌
 * @param { Number } count - 副露の種類を表す（ポンは2, カンは3）
 */
export function removeTilesFromHand(player, tile, count){

  const taken = [];
  
  // 保留: 5s / 5pのポンの場合、赤を含む晒し方かそうでないかを選択させる
  for(let i = 0; i < player.hand.length && taken.length < count; i++){
    if(sameTile(player.hand[i], tile)){
      taken.push(player.hand.splice(i, 1)[0]);
      i--;
    }
  }
  return taken;
}

export function placeCalledTile(handTiles, calledTile, from){

    // 牌オブジェクトを区別する（sidewaysは横向きにするかを表す）
    const rotatedCalled = { tile: calledTile, sideways: true };            // 副露を宣言した牌
    const normalHand = handTiles.map(t => ({ tile: t, sideways: false}));  // 宣言者の手牌にある面子

    switch(from){

        case "left":
            // 上家から → 面子の最も左の牌を横向きにする
            return [rotatedCalled, ...normalHand];


        case "right":
            // 下家から → 面子の最も右の牌を横向きにする
            return [...normalHand, rotatedCalled];

        case "top":
            // 対面から → 面子の左から2番目を横向きにする
            return [
                ...normalHand.slice(0, 1),  // 左から1番目の要素
                rotatedCalled,
                ...normalHand.slice(1)      // 左から2番目だった要素
            ];
    }
}

// -------------------------
// 副露牌表示
// -------------------------
export function getMeldTilesForRender(meld) {

    const tiles = [...meld.tiles];

    if(meld.type === "pon"){

        const calledTile = tiles.pop();
        return placeCalledTile(tiles, calledTile, meld.from);
    }

    if(meld.type === "daiminkan"){

        const calledTile = tiles.pop();
        return placeCalledTile(tiles, calledTile, meld.from);
    }

    if(meld.type === "ankan"){

        return [
            { tile: tiles[0], sideways: false, back: true },
            { tile: tiles[1], sideways: false, back: false },
            { tile: tiles[2], sideways: false, back: false },
            { tile: tiles[3], sideways: false, back: true },
        ];
    }

    if(meld.type === "shominkan"){

        const baseTiles = tiles.slice(0, 3);
        const addedTile = tiles[3];
        const baseItems = placeCalledTile(baseTiles.slice(0, 2), baseTiles[2], meld.from);

        return baseItems.map(item => 
            item.sideways
                ? {
                    ...item,
                    stacked: {
                        tile: addedTile,
                        sideways: true
                    }
                  }
                : item
        );
    }

}

const CLOCKWISE = ["bottom", "left", "top", "right"];          // 時計回りのpositionの並び順
const COUNTER_CLOCKWISE = ["bottom", "right", "top", "left"];  // 反時計回りのpositionの並び順

// ----------
// 指定positionにプレイヤーがいない場合次のプレイヤーを探す
// ----------
/** 
 * @param { string } preferredPos - 取得したいposition
 * @param { Set<string> } occupiedPositions - プレイヤーのpositionの集合
 * @param { string[] } directionOrder - 探索する向きを表す配列（CLOCLWISE / COUNTER__CLOCKWISE） 
 * @returns 
 */
function findExistingPosition(preferredPos, occupiedPositions, directionOrder){

if (occupiedPositions.has(preferredPos)) {
    console.log(`%c[findExistingPosition] 指定positionが含まれている\n指定position: ${preferredPos}`, "color: #4b88c2;");
    return preferredPos;
  }

  const startIndex = directionOrder.indexOf(preferredPos);
  if (startIndex === -1) return preferredPos;

  for (let i = 1; i < directionOrder.length; i++) {
    const candidate = directionOrder[(startIndex + i) % directionOrder.length];

    if (occupiedPositions.has(candidate)) {
      console.log(`%c[findExistingPosition]探索結果\n指定position: ${preferredPos}, 結果: ${candidate}`, "color: #4b88c2;");
      return candidate;
    }
  }

  console.log(`%c[Reject: findExistingPosition] 指定positionが見つからなかった\n指定position: ${preferredPos}`, "color: #e44848;");
  return preferredPos;
}

// ----------
// 副露者からみた打牌者のpositionを取得する
// ----------
/*
function getRelativeFrom(callerWind, targetWind, players = []){

    //
    //  bottom, right, topの場合はleft, bottom, left, topの場合はrightを参照しないように
    //  する必要がある
    //
    //  ・rightが存在しない場合に備えて、rightから反時計回りに次のプレイヤー（top）を探す
    //  ・leftは時計回りに次のプレイヤー（top）を探す
    //

    const nextWind = (callerWind % 3) + 1;        // 下家
    const prevWind = ((callerWind + 1) % 3) + 1;  // 上家

    let rawFrom = "top";
    if(targetWind === prevWind){
      rawFrom = "left";
    } else if(targetWind === nextWind){
      rawFrom = "right";
    }

    // 実際にプレイヤーがいるpositionを集合にする
    const occupiedPositions = new Set(
      players.map(p => p.position).filter(Boolean)
    );

    if(occupiedPositions.size === 0){
      return rawFrom;
    }

    // rightがあるか存在確認してから返す
    if(rawFrom === "right"){
      return findExistingPosition("right", occupiedPositions, COUNTER_CLOCKWISE);
    }
    // leftがあるか存在確認して返す
    if(rawFrom === "left"){
      return findExistingPosition("left", occupiedPositions, CLOCKWISE);
    }

    return rawFrom;
}
    *//*
function getRelativeFrom(callerWind, targetWind, players = [], discarder = null) {
  const nextWind = (callerWind % 3) + 1;        // 下家
  const prevWind = ((callerWind + 1) % 3) + 1;  // 上家

  let rawFrom = "top";
  let searchOrder = CLOCKWISE;

  if (targetWind === prevWind) {
    rawFrom = "left";
    searchOrder = COUNTER_CLOCKWISE; // 上家側は反時計回りに探す
  } else if (targetWind === nextWind) {
    rawFrom = "right";
    searchOrder = CLOCKWISE;         // 下家側は時計回りに探す
  }

  const occupiedPositions = new Set(
    players.map(p => p.position).filter(Boolean)
  );

  if (occupiedPositions.size === 0) {
    return rawFrom;
  }

  // 鳴かれた相手の実際の画面positionが分かっていて、それが存在すればそれを優先
  if (discarder?.position && occupiedPositions.has(discarder.position)) {
    return findExistingPosition(discarder.position, occupiedPositions, searchOrder);
  }

  if (rawFrom === "right" || rawFrom === "left") {
    return findExistingPosition(rawFrom, occupiedPositions, searchOrder);
  }

  return rawFrom;
}
  */
function getMeldFrom(callerPos, discarderPos) {
  // 自分の捨て牌が副露された場合（鳴かれた人が bottom）
  if (discarderPos === "bottom") {
    switch (callerPos) {
      case "left":  return "right";
      case "right": return "left";
      case "top":   return "top";
    }
  }

  // 自分が副露した場合（鳴いた人が bottom）
  if (callerPos === "bottom") {
    switch (discarderPos) {
      case "left":  return "left";
      case "right": return "right";
      case "top":   return "top";
    }
  }

  // 他家同士の副露
  switch (callerPos) {
    case "left":
      if (discarderPos === "top")   return "left";
      if (discarderPos === "right") return "top";
      break;

    case "right":
      if (discarderPos === "top")   return "right";
      if (discarderPos === "left")  return "top";
      break;

    case "top":
      if (discarderPos === "left")  return "right";
      if (discarderPos === "right") return "left";
      break;
  }

  return "top";
}

export function updateMelds(viewPlayers, myIndex){

    viewPlayers.forEach(p => {
        const areaId = 
            p.position === "bottom"
                ? "player-melds"
                : `opponent${p.relativeIndex}-melds`;

        const area = document.getElementById(areaId);

        // 副露者以外は弾く
        //if(p.serverIndex !== myIndex) return;
    
        // 描画前に初期化する
        area.classList.remove("meld-top", "meld-right", "meld-bottom", "meld-left");
        area.classList.add(`meld-${p.position}`);
        area.innerHTML = "";

        p.melds.forEach(meld => {
            const meldGroup = document.createElement("div");
            meldGroup.className = "meld-group";

            // ----------
            // 暗槓
            // ----------
            if(meld.type === "ankan"){
              const renderTiles = getMeldTilesForRender(meld);

              // 両端をback.pngで描画する
              renderTiles.forEach(obj => {
                const img = obj.back ? createBackImg() : createTileElement(obj.tile);
                meldGroup.appendChild(img);
              })
            }


            // ----------
            // ポン・大明槓・小明槓
            // ----------
            // 副露宣言した相手をviewPlayerから探す
            const discarder = viewPlayers.find(
                p => p.serverIndex === meld.fromIndex
            );

            const fromPos = getMeldFrom(p.position, discarder.position);
            console.log("副露者: ", p.wind, "鳴かれたプレイヤー: ", discarder.wind, "from: ", fromPos);

            const renderTiles = getMeldTilesForRender({
                ...meld,
                from: fromPos
            });


            renderTiles.forEach(obj => {

                // sidways: true の牌（副露宣言した牌）は横向きにする
                if(obj.sideways){
                    const tileHeight = 60 * 0.7;  // 牌の高さ
                    const tileWidth = 40 * 0.7;   // 牌の幅

                    // y軸方向にはoffsetだけ不足し、x軸方向にはoffsetだけめり込む
                    const offset = (tileHeight / 2) - (tileWidth / 2);

                    // y軸方向にずらす
                    img.style.transform = `translate(0, ${offset}px) rotate(-90deg)`;

                    // x軸方向には副露先によってずらす向きを決める
                    switch(fromPos){

                        case "left":
                            img.style.marginRight = "7px";
                            break;

                        case "right":
                            img.style.marginLeft = "7px";
                            break;
                        
                        case "top":
                            img.style.margin = "0 7px";
                            break;
                    }
                }

                meldGroup.appendChild(img);

                // 小明槓では既存の面子の横向きの牌の上に宣言牌を横向きにして重ねる
                if(obj.stacked){

                    const stackedImg = createTileElement(obj.stacked.tile);
                    stackedImg.style.transform = "rotate(-90deg)";
                    stackedImg.classList.add("shominkan-stacked");
                    meldGroup.appendChild(stackedImg);
                }

            });
            area.appendChild(meldGroup);
        });
    });
}

// 牌要素作成
export function createTileElement(tile) {
  const img = document.createElement("img");
  img.src = tileToImage(tile);
  img.className = "tile";
  return img;
}

/* 北抜き後の牌描画*/
export function updateNorthTiles(viewPlayers = []) {
  viewPlayers.forEach(p => {
    const areaId = p.position === "bottom"
        ? "player-north"
        : `opponent${p.relativeIndex}-north`;

    const area = document.getElementById(areaId);
    area.innerHTML = "";
    const count = p.northCount;

    for(let i = 0; i < count; i++){
      const img = createTileElement({ suit:"wind", value:4 });
      area.appendChild(img);
    }
  });

}

// ----------
// 積み棒・供託の更新
// ----------
export function updateCounterArea(state){

  const honbaEl = document.getElementById("honba-count");
  if(honbaEl){
    honbaEl.textContent = state.honba;
  }

  const kyotakuEl = document.getElementById("kyotaku-count");
  if(kyotakuEl){
    kyotakuEl.textContent = state.kyotaku;
  }
}


// ------------------------------ 
// 相対点数表示
// ------------------------------ 
export function updateRelativeScores(viewPlayers) {

  //
  //  showRelativeScoresがtrueであるプレイヤーの山は、絶対点数ではなく相対点数で表示する
  //
  //  絶対点数: 自分や相手の現在の持ち点をそのまま表示する
  //  相対点数: 自分や相手の持ち点を、自分を基準にどれだけ離れているかで表示する
  //
  //  ・Playerインスタンスが持つshowRelativeScoresプロパティは初期値がfalseであり、
  //  　奇数回のクリックで相対点数表示、偶数回で絶対点数表示になる
  //

  const selfIndex = viewPlayers.findIndex(p => p.position === "bottom");
  const selfScore = viewPlayers[selfIndex].score;
  const showRelativeScores = viewPlayers[selfIndex].showRelativeScores;


  for (let i = 0; i < viewPlayers.length; i++) {

    const p = viewPlayers[i];
    const elem = document.getElementById(`score-${p.position}`);
    if (!elem) continue;

    // 絶対点数表示
    if (!showRelativeScores) {
      elem.textContent = p.score;
      elem.style.color = "black";
      continue;
    }

    // 相対点数表示
    // ----------
    if (i === selfIndex) {
      // 自分は常に +0（グレー）
      elem.textContent = "+0";
      elem.style.color = "#888";
      continue;
    }

    const diff = p.score - selfScore;

    // diff = 0 のとき
    if (diff === 0) {
      elem.textContent = "+0";
      elem.style.color = "#888"; // グレー
      continue;
    }

    // diff > 0（相手のほうが点数が高い）
    if (diff > 0) {
      elem.textContent = `+${diff}`;
      elem.style.color = "blue";
      continue;
    }

    // diff < 0（自分のほうが点数が高い）
    elem.textContent = `${diff}`; // diff は負なのでそのまま "-◯"
    elem.style.color = "red";
  }
}



// ------------------------------ 
// ターンインジケーター
// ------------------------------
export function updateTurnIndicator(currentPlayer, players) {
  // まず全部リセット
  ["bottom", "right", "top", "left"].forEach(pos => {
    const w = document.getElementById(`wind-${pos}`);
    const s = document.getElementById(`score-${pos}`);
    if (w) w.classList.remove("turn-highlight");
    if (s) s.classList.remove("turn-highlight");
  });

  ["wall-top", "wall-right", "wall-bottom", "wall-left"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });

  // 今の手番プレイヤーの座席を取得
  const pos = players[currentPlayer].position; // ← ここがポイント

  // スコア枠を光らせる
  const w = document.getElementById(`wind-${pos}`);
  const s = document.getElementById(`score-${pos}`);
  if (w) w.classList.add("turn-highlight");
  if (s) s.classList.add("turn-highlight");

  // 山の縁を方向に応じて点滅
  if (pos === "bottom") document.getElementById("wall-bottom").style.display = "block";
  if (pos === "right")  document.getElementById("wall-right").style.display  = "block";
  if (pos === "top")    document.getElementById("wall-top").style.display    = "block";
  if (pos === "left")   document.getElementById("wall-left").style.display   = "block";
}

// ----------
// フリテン表示
// ----------
export function updateFuritenIndicator(player){
  const el = document.getElementById("furiten-indicator");
  if(!el) return;

  if(player.isFuriten){
    el.classList.remove("hidden");
    console.log("%c[updateFuritenIndicator] フリテン表示をオン", "color: #4b88c2;");
  } else {
    el.classList.add("hidden");
    console.log("%c[updateFuritenIndicator] フリテン表示をオフ", "color: #4b88c2;");
  }
}

  // -------------------------
  // 風と優先順位の割り当て
  // -------------------------  
export function assignSeatsByWind(players, playerWind) {
  const bottomWind = playerWind; //自分は常に下

  let rightWind, topWind, leftWind;

    players[0].position = "bottom";
    players[0].wind = bottomWind;

  if (bottomWind === 1) {      // 自分が東
    rightWind = 2;             // 南
    topWind = 3;               // 西

    players[1].position = "right";
    players[2].position = "top";

    players[1].wind = rightWind;
    players[2].wind = topWind;

    players[0].priority = 0;
    players[1].priority = 1;
    players[2].priority = 2;
    
    } else if (bottomWind === 2) { // 自分が南
      leftWind = 1;              // 東
      rightWind = 3;             // 西

      players[1].position = "left";
      players[2].position = "right";

      players[1].wind = leftWind;
      players[2].wind = rightWind;

      players[0].priority = 1;
      players[1].priority = 0;
      players[2].priority = 2;
    
    } else if (bottomWind === 3) { // 自分が西
      topWind = 1;               // 東
      leftWind = 2;              // 南

      players[1].position = "top";
      players[2].position = "left";

      players[1].wind = topWind;
      players[2].wind = leftWind;

      players[0].priority = 2;
      players[1].priority = 0;
      players[2].priority = 1;

    }

  }

  // -------------------------
  // CPUの手牌のクラスを指定
  // -------------------------
export function updateCPUHandPosition(players) {

  const opponent1 = players[1];
  const opponent2 = players[2];

  const area1 = document.getElementById("opponent1-hand");
  const area2 = document.getElementById("opponent2-hand");

  if(!area1 || !area2) return;

  // 既存クラスをリセット
  area1.className = "hand-area opponent";
  area2.className = "hand-area opponent";

  // opponent1
  area1.classList.add(`hand-${opponent1.position}`);

  // opponent2
  area2.classList.add(`hand-${opponent2.position}`);
}


  // -------------------------
  // 山の表示
  // -------------------------
export function updateTableInfo(round, kyoku, wall, wallIndex, players) {
  const roundNames = ["", "東", "南", "西"];
  document.getElementById("round-display").textContent =
    `${roundNames[round]}${kyoku}局`;

  const remain = wall.length - wallIndex;
  document.getElementById("wall-count").textContent = `${remain}`;

  const windChar = {1:"東", 2:"南", 3:"西"};

  // ★ assignSeatsByWind() が wind をセット済み
  const bottomWind = players[0].wind;

  // ★ 右・上・左のプレイヤーを position から判定
  let rightWind = null;
  let topWind   = null;
  let leftWind  = null;

  for (const p of players) {
    if (p.position === "right") rightWind = p.wind;
    if (p.position === "top")   topWind   = p.wind;
    if (p.position === "left")  leftWind  = p.wind;
  }

  // ★ まず全枠を非表示にする
  document.getElementById("wind-right").style.display = "none";
  document.getElementById("wind-top").style.display   = "none";
  document.getElementById("wind-left").style.display  = "none";

  document.getElementById("score-right").style.display = "none";
  document.getElementById("score-top").style.display   = "none";
  document.getElementById("score-left").style.display  = "none";

  // ★ bottom は必ず表示
  document.getElementById("wind-bottom").style.display = "flex";
  document.getElementById("score-bottom").style.display = "block";

  // ★ 存在する座席だけ表示
  if (rightWind !== null) {
    document.getElementById("wind-right").style.display = "flex";
    document.getElementById("score-right").style.display = "block";
  }
  if (topWind !== null) {
    document.getElementById("wind-top").style.display = "flex";
    document.getElementById("score-top").style.display = "block";
  }
  if (leftWind !== null) {
    document.getElementById("wind-left").style.display = "flex";
    document.getElementById("score-left").style.display = "block";
  }

  // ★ 風文字を反映
  document.getElementById("wind-bottom").textContent = windChar[bottomWind];
  document.getElementById("wind-right").textContent  = rightWind ? windChar[rightWind] : "";
  document.getElementById("wind-top").textContent    = topWind ? windChar[topWind] : "";
  document.getElementById("wind-left").textContent   = leftWind ? windChar[leftWind] : "";

  // ★ 赤背景リセット
  ["wind-bottom", "wind-right", "wind-top", "wind-left"].forEach(id=>{
    document.getElementById(id).classList.remove("east-wind");
  });

  // ★ 東のプレイヤーだけ赤背景
  if (bottomWind === 1) document.getElementById("wind-bottom").classList.add("east-wind");
  if (rightWind  === 1) document.getElementById("wind-right").classList.add("east-wind");
  if (topWind    === 1) document.getElementById("wind-top").classList.add("east-wind");
  if (leftWind   === 1) document.getElementById("wind-left").classList.add("east-wind");

// ★ 点数表示（座席順に合わせる）
for (let i = 0; i < 3; i++) {
  const pos = players[i].position;

  if (pos === "bottom") {
    document.getElementById("score-bottom").textContent = players[i].score;
  }
  if (pos === "right") {
    document.getElementById("score-right").textContent = players[i].score;
  }
  if (pos === "top") {
    document.getElementById("score-top").textContent = players[i].score;
  }
  if (pos === "left") {
    document.getElementById("score-left").textContent = players[i].score;
  }
}

}
