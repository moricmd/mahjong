// js/pvpClient.js
import { updateGameLayout } from "./gameUI.js";
import {
  showScreen,
  renderPlayerHand,
  renderOpponentHand,
  renderDiscards,
  renderDoraIndicators,
  updateTableInfo,
  updateTurnIndicator,
  updateMelds,
  updateNorthTiles,
  updateCounterArea,
  updateRelativeScores
} from "./UI.js";
import { renderActionButtons } from "./buttonUI.js";
import { getSeatPosition } from "./rules.js";

let currentSocket = null;

let currentState = null;  // サーバーのGameインスタンスのステートを保持する変数
let shownEndRoundKey = null;
let fixedSeatPositions = null;  // 東1局での座り順を保持するマップ


// ----------
// マッチング時の待機UIを表示する
// ----------
let startGameTimer = null;  // ゲーム画面への切り替えオブジェクト
function updateMatchingUI(currentCount){

    const requireCount = 3;  // マッチングの必要人数

    const statusEl = document.getElementById("matching-status");
    statusEl.style.display = "flex";

    // 3人集まったら3秒後にgame-scrrenに切り替える
    if(currentCount >= requireCount){
        statusEl.textContent = "開始します";

    // 待機中は待機用メッセージを表示
    } else {
        statusEl.textContent = `マッチング中... (${currentCount}/${requireCount})`;
    }

}

// ------------------------------
// 自動理牌
// ------------------------------
const autoSortBtn = document.getElementById("auto-sort-btn");
let autoSort = true;
autoSortBtn.textContent = "自動整理：ON";

if (autoSortBtn) {
  autoSortBtn.textContent = "自動整理：ON";
  autoSortBtn.addEventListener("click", () => {
    autoSort = !autoSort;
    autoSortBtn.textContent = `自動整理：${autoSort ? "ON" : "OFF"}`;

    if (currentState) {
      const viewPlayers = buildViewPlayers(currentState);
      renderGameState(currentSocket, currentState, viewPlayers, autoSort);
    }
  });
}

// ----------
// 相対点数表示
// ----------
const tableInfoEl = document.getElementById("table-info");
tableInfoEl.addEventListener("click", onWallClick);

function onWallClick(){

  const myIndex = currentState.myIndex;
  const myInfo = currentState.playersInfo[myIndex];

  myInfo.showRelativeScores = !myInfo.showRelativeScores;

  const viewPlayers = buildViewPlayers(currentState);
  renderGameState(currentSocket, currentState, viewPlayers, autoSort);

}


/**
 * 対人戦クライアント側のSocketイベントと画面描画を初期化する
 * @param { Socket } socket - Socket.io クライアントインスタンス
 */
export function clientEvent(socket) {

  // プレイヤーが参加したとき
  socket.on("playerJoined", count => {
    updateMatchingUI(count);
  });

  // 3人揃ったらゲームを開始する
  socket.on("gameStart", () => {
    console.log("ゲーム開始");

    showScreen("game-screen");

    fixedSeatPositions = null;

    // リサイズ時にgame-screenをタブの大きさに追従させる
    // ゲーム開始前にリサイズイベントが発生しないよう、ゲーム開始後にリスナーを登録
    window.addEventListener("resize", () => {

      requestAnimationFrame(() => {
        const viewPlayers = buildViewPlayers(currentState);
        updateGameLayout(viewPlayers);
      });
    });

    if(currentState){

      requestAnimationFrame(() => {
        const viewPlayers = buildViewPlayers(currentState);
        renderGameState(socket, currentState, viewPlayers, autoSort);
      })
    }
  });

  // サーバーからの最新ステート受信＆描画
  socket.on("updateGameState", (state) => {
    console.log("サーバーから状態を受信:", state);

    currentState = state;
    window.myIndex = state.myIndex;

    const viewPlayers = buildViewPlayers(state);
    renderGameState(socket, currentState, viewPlayers, autoSort);

    // 保留: alertを出して確認が済んだら次局へ
  if (state.state === "EndRound" && state.nextRoundArgs) {
    const key = `${state.round}-${state.kyoku}-${state.wallIndex}-${state.nextRoundArgs.isDraw}`;
    if (shownEndRoundKey !== key) {
      shownEndRoundKey = key;

      const args = state.nextRoundArgs;
      if (args.isDraw) {
        alert(`流局\n本場: ${args.honba ?? 0}`);
      } else if (args.winPayload) {
        const win = args.winPayload;
        const label = win.type === "tsumo" ? "ツモ" : "ロン";
        const yakuText = (win.yakuList || []).join(" / ");
        alert(
          `プレイヤー${win.winnerIndex} ${label}\n` +
          `han= ${win.han}\n` +
          `fu= ${win.fu}\n` +
          `yaku= ${yakuText}\n` +
          `score= ${win.score}`
        );
      }

      socket.emit("ackNextRound", args);
    }
  } else if (state.state !== "EndRound") {
    shownEndRoundKey = null;
  }
  });
}


/**
 * サーバーの絶対インデックス（0, 1, 2）の情報を、
 * 自分（bottom）を先頭にしたクライアント表示用配列に変換する
 */
function buildViewPlayers(state) {
  const myIndex = state.myIndex;
  const myWind = state.playersInfo[myIndex].wind;

  if(!fixedSeatPositions){
    fixedSeatPositions = {};
    for(let i = 0; i < 3; i++){
      fixedSeatPositions[i] = getSeatPosition(myWind, state.playersInfo[i].wind);
    }
  }
  const viewPlayers = [];

  for (let offset = 0; offset < 3; offset++) {
    const targetIndex = (myIndex + offset) % 3;
    const info = state.playersInfo[targetIndex];
    const assignedPosition = fixedSeatPositions[targetIndex]

    viewPlayers.push({
      ...info,
      serverIndex: targetIndex,
      relativeIndex: offset,
      position: assignedPosition,
      hand: offset === 0 ? state.myHand : new Array(info.handCount).fill(null)
    });
  }

  // updateTableInfo が players[0] を自分（bottom）として参照するため先頭に置く
  viewPlayers.sort((a, b) => {
    if (a.position === "bottom") return -1;
    if (b.position === "bottom") return 1;
    return 0;
  });

  return viewPlayers;
}

// ----------
// 表示できるアクションボタンの種類を取得する
// ----------
function getAvailableActions(availableActions){

  if(!availableActions){
    console.log("%c[Reject: getAvailableActions] 表示できるアクションボタンがない", "color: #e44848;");
    return [];
  }

  const actions = [];

  // キャンセルボタンは自身のみ表示する
  if(availableActions.canCancelRiichi){
    actions.push("cancel");
    return actions;
  }

  if(availableActions.canRiichi) actions.push("riichi");
  if(availableActions.canTsumo) actions.push("tsumo");
  if(availableActions.canRon) actions.push("ron");
  if(availableActions.canPon) actions.push("pon");
  if(availableActions.canKan) actions.push("kan");
  if(availableActions.canNorth) actions.push("north"); 

  return actions;

}


// ----------
// アクションボタンの押下情報を送信する
// ----------
function sendClickedButtonInfo(socket, state, type){

  const playerIndex = state.myIndex;

  if(!state) return;

  switch(type){

    case "riichi":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: 立直ボタンが押された`, "color: #7a0808;");
      socket.emit("playerRiichi");
      break;

    case "cancel":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: キャンセルボタンが押された`, "color: #7a0808;");
      socket.emit("playerCancelRiichi");
      break;

    case "tsumo":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: ツモボタンが押された`, "color: #7a0808;");
      socket.emit("playerTsumo");
      break;

    case "ron":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: ロンボタンが押された`, "color: #7a0808;");
      socket.emit("playerRon");
      break;

    case "pon":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: ポンボタンが押された`, "color: #7a0808;");
      socket.emit("playerPon");
      break;

    case "kan":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: カンボタンが押された`, "color: #7a0808;");

      const candidates = state.availableActions?.kanCandidates ?? [];
      if(candidates.length === 0){
          console.log("%c[Reject: sendClickedButtonInfo(kan)] カン候補が存在しない", "color: #e44848;");
          return;
      }

      const selectedIndex = 0;
      const selectedCandidates = candidates[selectedIndex ?? 0];
      console.log("カン情報: ", JSON.stringify(selectedCandidates));
      socket.emit("playerKan",{
        candidates: selectedCandidates
      });
      break;

    case "north":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: 北抜きボタンが押された`, "color: #7a0808;");
      socket.emit("playerNorth");
      break;

    case "skip":
      console.log(`%c[ClickedActionButton] プレイヤー${playerIndex}: スキップボタンが押された`, "color: #7a0808;");
      socket.emit("playerSkip");
      break;

  }
}


/**
 * 変換済みの状態をもとに各UIコンポーネントを描画する
 */
function renderGameState(socket, state, viewPlayers, autoSort) {
  // 卓・局・残り山札・風・点数の更新
  updateTableInfo(
    state.round,
    state.kyoku,
    { length: state.wallLength },
    state.wallIndex,
    viewPlayers
  );

  // 山の表示を切り替え
  updateRelativeScores(viewPlayers);

  // 立直候補牌を取得
  const candidates = viewPlayers[0].isWaitingRiichi
    ? state.availableActions.riichiCandidates
    : null;

  // 自分の手牌描画と打牌送信
  renderPlayerHand(
    viewPlayers[0],
    (tileIndex) => {
      if (
        currentState &&
        state.turn === state.myIndex &&
        state.state === "Discard"
      ) {
        // 保留: 自動整理をOFFにして打牌すると打牌できない
        socket.emit("playerDiscard", { tileIndex });
      }
    },
    autoSort,
    candidates
  );

  // 全員の手牌描画
  viewPlayers.forEach((p, i) => {

    // 対戦相手なら手牌をback.pngで描画
    if(p.position !== "bottom"){
      renderOpponentHand(p);
    }
    renderDiscards(i, p.discards, p.position);
  });

  // アクションボタンの描画
  const actionType = getAvailableActions(state.availableActions);
  if(actionType.length > 0){
    renderActionButtons(actionType, (type) => {
      sendClickedButtonInfo(socket, currentState, type)
    });
  } else {
    const container = document.getElementById("action-buttons");
    if(container){
      container.innerHTML = "";
    }
  }

  // 副露時の面子の描画
  updateMelds(viewPlayers, state.myIndex);

  // 北抜きエリアの描画・更新
  updateNorthTiles(viewPlayers);

  // 積み棒と供託の表示の更新
  updateCounterArea(state);

  // ドラ表示牌の描画・更新
  renderDoraIndicators(state.doraIndicators ?? [], state.openDoraCount);

  // ターン表示とレイアウト更新
  const relativeTurn = viewPlayers.findIndex(p => p.serverIndex === state.turn);
  updateTurnIndicator(relativeTurn, viewPlayers);
  updateGameLayout(viewPlayers);
}

