// handler.js

import { onRiichi, onCancelRiichi, onPon, onAnkan, onDaiminkan, onShominkan, onNorth } from "./action.js";

/**
 * 対人戦でアクションボタンを押した際、イベントハンドラを呼びサーバーに送信する
 */

// ----------
// 立直
// ----------
export function handleRiichi(game, playerIndex){

    if(playerIndex !== game.turn || game.state !== "Discard") return;

    const p = game.players[playerIndex];
    if(!p) return;

    onRiichi(game, playerIndex);

    // 立直待ち状態ならキャンセルボタンのフラグをtrueにする
    if(p.isWaitingRiichi){
        game.availableActionsByPlayer[playerIndex] = {
            ...(game.availableActionsByPlayer[playerIndex]),
            canCancelRiichi: true
        };

        game.broadcastGameState();
    }
}


// ----------
// キャンセル
// ----------
export function handleCancelRiichi(game, playerIndex){

    if(playerIndex !== game.turn || game.state !== "Discard") return;

    const p = game.players[playerIndex];
    if(!p || !p.isWaitingRiichi) return;

    onCancelRiichi(game, playerIndex);

    // キャンセルボタンのフラグを消して戻る
    game.availableActionsByPlayer[playerIndex].canCancelRiichi = false;
    game.broadcastGameState();
}

// ----------
// ツモ
// ----------
export function handleTsumo(game, playerIndex){

    if(playerIndex !== game.turn || game.state !== "Discard") return;

    const p = game.players[playerIndex];
    if(!p) return;

    game.tsumoPayment(p.tsumoResult);
}

// ----------
// ロン
// ----------
export function handleRon(game, playerIndex){

    if(game.state !== "WaitCall") return;

    const p = game.players[playerIndex];
    if(!p) return;

    // 応答結果を記録
    game.recordCallResponse(playerIndex, "ron");
}

// ----------
// ポン
// ----------
export function handlePon(game, playerIndex){
    if(game.state !== "WaitCall") return;

    const p = game.players[playerIndex];
    if(!p) return;

    // 実行可能アクションを消して、応答結果を記録
    game.availableActionsByPlayer[playerIndex] = {};
    game.recordCallResponse(playerIndex, "pon");
}

// ----------
// カン
// ----------
export function handleKan(game, playerIndex, payload = null){

    const p = game.players[playerIndex];
    if(!p) return;

    // 大明槓
    if(game.state === "WaitCall"){

        game.availableActionsByPlayer[playerIndex] = {};
        game.recordCallResponse(playerIndex, "kan");
        return;
    }


    // 暗槓・小明槓
    if(game.state === "Discard" && game.turn === playerIndex){

        const actions = game.availableActionsByPlayer?.[playerIndex];
        const candidates = actions?.kanCandidates ?? [];

        // 保留: 暗槓と小明槓が同時に可能な場合にどちらかを選択させる
        // 現時点では片方のみとする
        const selected = payload?.candidates ?? candidates[0];

        // アクションを消去
        game.availableActionsByPlayer[playerIndex] = {};

        // カンの種類から分岐
        let executed = false;
        if(selected.type === "ankan"){
            executed = onAnkan(game, playerIndex, selected.tile);
        } else if(selected.type === "shominkan"){
            executed = onShominkan(game, playerIndex, selected.tile);
        }

        // 更新する
        if(executed){
            game.broadcastGameState();
            game.step();
        }
    }
}

// ----------
// 北抜き
// ----------
export function handleNorth(game, playerIndex){

    if(game.state !== "Discard") return;

    const p = game.players[playerIndex];
    if(!p) return;

    onNorth(game, playerIndex);
    game.step();
}

// ----------
// スキップ
// ----------
export function handleSkip(game, playerIndex){

    // 自分のターン（Discardステート）なら、ボタンUIを非表示にする
    const p = game.players[playerIndex];
    if(!p) return;

    game.availableActionsByPlayer[playerIndex] = {};

    // 相手のターン（WaitCallステート）なら、他のアクションを拒否するアクションとなる
    if(game.state === "WaitCall"){
        game.recordCallResponse(playerIndex, "skip");
    }

    game.broadcastGameState();
}