// game.js

import { generateTiles, shuffle } from "./tiles.js";
import { Player } from "./player.js";
import { judgeYaku } from "./yaku.js";
import { calcScore } from "./score.js";
import { onRiichi, onCancelRiichi, onPon, onKan, onAnkan, onDaiminkan, onShominkan, onNorth,
         addKanDora,
         canRiichi, canTsumo, canRon, canCallForOpponent, canCallForMe, canNorth
        } from "./action.js";
import { checkTenpai, isTenpaiNow, getRiichiCandidates,
         sameTile,
         checkDiscardFuriten, missedRonFuriten,
         calcNotenPenalty
        } from "./rules.js";

export class Game {

    constructor(roomSockets){

        this.roomSockets = roomSockets;

        this.players = [
            new Player(0, false),
            new Player(1, false),
            new Player(2, false)
        ];

        this.state = "Init";
        this.turn = 0;
        this.turnCount = 0;

        this.wallIndex = 0;  // 次のプレイヤーがツモる牌のカーソル
        this.honba = 0;
        this.kyotaku = 0;

        this.isFirstTurn = true;  // 天和・地和・ダブル立直（一巡限定役）の成立フラグ
                                  // （初期値はtrue、副露が行われるまたは2巡目が回ってきたらfalseにする）

        this.wall = [];
        this.rinshan = [];
        this.doraIndicators = [];
        this.uraIndicators = [];
        this.openDoraCount = 1;

        this.round = 1;
        this.kyoku = 1;
        this.dealer = 0;

        this.lastDiscarder = null;

        this.callResponses = {};

        this.calledKanPlayers = new Set();  // カンをしたプレイヤーの名簿
        this.totalKanCount = 0;             // カンされた回数

        this.pendingKanDora = false;        // 明槓時にめくるカンドラのフラグ
                                            //
                                            // ・明槓ではカンドラをめくるタイミングが打牌成立時・直後の打牌に対しての副露成立時となるため
                                            // 　明槓直後の打牌であるかを記録するプロパティを設ける 
                                            //

        this.lastWinResult = null;

        this.nextRoundAcks = new Set();

        this.initGame();
    }

    // ----------
    // 初期化
    // ----------
    initGame(){

        // 東: 1, 南: 2, 西: 3 に対応
        const winds = [1, 2, 3];

        this.players.forEach((p, idx) => {
            p.wind = winds[idx];
            p.position = ["bottom", "right", "left"][idx];
        });

        this.dealer = 0;          // インデックスが0のプレイヤーは親・起家
        this.turn = this.dealer;  // 親の第一ツモから始める

        this.buildWall();
        this.deal();
    }

    // ----------
    // 山構築
    // ----------
    buildWall(){

        // 牌生成してシャッフルしておく
        const tiles = generateTiles();
        shuffle(tiles);

        // 王牌をtilesの末尾から切り出して作る
        this.rinshan = tiles.splice(-8);  // 嶺上牌は8枚（カン最大4回, 北抜き最大4回）
        this.rinshan.forEach(t => t.type = "rinshan");

        this.doraIndicators = tiles.splice(-5);  // ドラ表示牌は5枚
        this.doraIndicators.forEach(t => t.type = "dora");

        this.uraIndicators = tiles.splice(-5);  // 裏ドラ表示牌は5枚
        this.uraIndicators.forEach(t => t.type = "uraDora");

        this.openDoraCount = 1;

        // 残りを山とする
        this.wall = tiles;
        this.wall.forEach(t => t.type = "wall");
        this.wallIndex = 0;
    }

    // ----------
    // 配牌
    // ----------
    deal(){

        // 13枚ずつ配る
        for(let i = 0; i < 13; i++){
            this.players.forEach(p => p.draw(this.wall[this.wallIndex++]));
        }

        // ----------
        // デバッグ用: 手牌の操作
        // ----------
        this.presetHand();

        this.players.forEach((_, idx) => this.sortHand(idx));

        this.state = "TurnStart";
        this.step();

    }


    startNewHand(){
        this.buildWall();
        this.wallIndex = 0;
        this.turnCount = 0;
        this.isFirstTurn = true;
        this.lastDiscarder = null;
        this.callResponses = {};
        this.availableActionsByPlayer = {};

        for(const p of this.players){

            p.hand = [];
            p.discards = [];
            p.melds = [];
            p.northCount = 0;
            p.isRiichi = false;
            p.isWaitingRiichi = false;
            p.isDoubleRiichi = false;
            p.isIppatsu = false;
            p.isMenzen = true;
            p.isTenpai = false;
            p.waitingTiles = [];
            p.isFuriten = false;
            p.furitenType = "none";
            p.canCallRon = false;
            p.ronResult = null;
            p.tsumoResult = null;
            p.pendingDiscard = null;

        }

        this.rotatePlayerWinds();
        this.turn = this.dealer;
        this.state = "TurnStart";
        this.deal();
    }

    // ----------
    // 自動理牌
    // ----------
    sortHand(playerIndex){

        const p = this.players[playerIndex];

        // 並び順の定義
        const windOrder = { 1: 0, 2: 1, 3: 2, 4: 3 };  // 東（value = 1） → 南 → 西 → 北
        const dragonOrder = { 1: 0, 2: 1, 3: 2 };      // 白（value = 1） → 發 → 中
        const suitOrder = { man: 0, pin: 1, sou: 2, wind: 3, dragon: 4 };


        // idでツモ牌かを厳密に判定
        const drawnId = p.pendingDraw?.id ?? null;       

        p.hand.sort((a, b) => {

            // ツモ牌は入れ替えない（末尾に固定する）
            if(drawnId != null){
                if(a.id === drawnId) return 1;
                if(b.id === drawnId) return -1;
            }

            // 異なる種類の牌は 萬子 → 筒子 → 索子 → 風牌 → 三元牌 の順に並べる
            // まず種類ごとに順に並べる
            if(suitOrder[a.suit] !== suitOrder[b.suit]){
                return suitOrder[a.suit] - suitOrder[b.suit];
            }

            // 数牌を順番に並べる
            if(["man", "pin", "sou"].includes(a.suit)){

                // 値が異なるなら昇順に並べる
                if(a.value !== b.value){
                    return a.value - b.value;
                }

                // 値が同じで、赤ドラなら 通常牌 → 赤ドラ の順に並べる
                return (a.red ? 1 : 0) - (b.red ? 1 : 0);

            }

            // 風牌の場合は 東 → 南 → 西 → 北 の順に並べる
            if(a.suit === "wind") return windOrder[a.value] - windOrder[b.value];

            // 三元牌の場合は 白 → 發 → 中 の順に並べる
            if(a.suit === "dragon") return dragonOrder[a.value] - dragonOrder[b.value];

            return 0;
    
        });
    }

    // ----------
    // 一発の消去
    // ----------
    clearIppatsu(){
        for(const p of this.players){
            p.isIppatsu = false;
        }
    }

    // ----------
    // プレイヤーの状態の送信
    // ----------
    broadcastGameState(extra = {}){

        this.roomSockets.forEach((socket, index) => {

            const playerState = {
                myIndex: index,
                myHand: this.players[index].hand,
                turn: this.turn,
                state: this.state,
                availableActions: this.availableActionsByPlayer?.[index] ?? null, 
                ...extra,

                playersInfo: this.players.map((p, i) => ({
                    score: p.score,
                    wind: p.wind,
                    isRiichi: p.isRiichi,
                    isWaitingRiichi: p.isWaitingRiichi,
                    discards: p.discards,
                    melds: p.melds,
                    northCount: p.northCount,
                    handCount: p.hand.length,
                    hasDrawnTile: Boolean(p.pendingDraw),
                    showRelativeScores: p.showRelativeScores
                })),

                wallLength: this.wall.length,
                wallIndex: this.wallIndex,
                doraIndicators: this.doraIndicators,
                openDoraCount: this.openDoraCount,
                round: this.round,
                kyoku: this.kyoku,
                honba: this.honba,
                kyotaku: this.kyotaku
            };

            socket.emit("updateGameState", playerState);
        });
    }

    step(){

        switch(this.state){

            // ----------
            // ゲーム管理
            // ----------
            // 後で実装
            case "Deal":
                this.deal();
                break;

            case "NextRound":
                this.broadcastGameState();
                break;

            case "EndRound":
                this.broadcastGameState();
                break;

            case "EndGame":
                alert("ゲーム終了（仮）");
                break;

            // ----------
            // ターン管理
            // ----------
            case "TurnStart":
                this.onTurnStart();
                break;

            case "Draw":
                this.onDraw();
                break;

            case "CheckDrawTile":
                this.checkDrawTileStep();
                break;

            case "Discard":
                this.discardStep();
                break;

            case "CheckDiscardTile":
                this.checkDiscardTileStep();
                break;

            case "WaitCall":
                this.callStep();
                break;

            case "NextTurn":
                this.onNextTurn();
                break;

        }
    }

    // ----------
    // TurnStart
    // ----------
    onTurnStart(){

        this.state = "Draw";
        this.step();
    }


    // ----------
    // Draw
    // ----------
    onDraw(){
        const p = this.players[this.turn];
        const tile = this.wall[this.wallIndex++];

        p.draw(tile);
        p.pendingDraw = tile;

        this.turnCount++;

        // 保留: 2巡目に一巡限定役の成立フラグを消す
        if(this.turnCount > this.players.length){
            this.isFirstTurn = false;
        }
        this.state = "CheckDrawTile";
        this.step();
    }


    // ----------
    // CheckDrawTile
    // ----------
    onCheckDrawTile(){

        const p = this.players[this.turn];
        const lastTile = p.pendingDraw;

        const resultList = {
            isTsumoWin: false,
            lastTile,
            winnerIndex: null,
            yakuResult: null
        };

        // ツモ牌が待ち牌であるか
        const isWaitingTiles = p.isTenpai && 
                               p.waitingTiles.some(w => sameTile(w, lastTile));

        if(!isWaitingTiles){
            console.log("%c[onCheckDrawTile] ツモ牌は待ち牌ではない", "color: #4b88c2;");
            return resultList;
        }

        // ----------
        // ツモ和了成立時
        // ----------
        const openDora = this.doraIndicators.slice(0, this.openDoraCount);
        const uraDora = p.isRiichi ? this.uraIndicators.slice(0, this.openDoraCount) : [];  // 裏ドラは立直していた場合に表ドラと同じ枚数だけ開く

        const yakuResult = judgeYaku(
            p,
            p.hand,
            lastTile,
            true,
            p.wind,
            this.round,
            openDora,
            uraDora,
            this.wallIndex >= this.wall.length
        );

        if(p.isRiichi){
            yakuResult.han += 1;
            if(p.isIppatsu) yakuResult.han += 1;
        }

        if(!yakuResult || yakuResult.han <= 0){
            console.log("[Reject: onCheckDrawTile] ツモ和了していない", "color: #e44848;");
            return resultList;
        }

        resultList.isTsumoWin = true;
        resultList.winnerIndex = this.turn;
        resultList.yakuResult = yakuResult;

        return resultList;

    }

    checkDrawTileStep(){
        console.log("%c[CheckDrawTile: checkDrawTileStep] 開始", "color: #4b88c2;");

        const index = this.turn;
        const p = this.players[index];
        const tsumoResult = this.onCheckDrawTile();

        // ツモ・立直・副露・北抜きフラグの取得
        const canTsumoWin = tsumoResult.isTsumoWin;
        const canRiichiNow = canRiichi(this, index);
        const selfCall = canCallForMe(this, index);
        const canNorthNow = canNorth(this, index);

        // ツモ和了可能ならPlayerインスタンスに結果を保存する
        if(canTsumoWin){
            p.tsumoResult = tsumoResult;
        } else {
            p.tsumoResult = null;
        }

        // 表示できるアクションボタンがあるか
        const hasAction = canTsumoWin || canRiichiNow || selfCall.canKan || canNorthNow;
        if(hasAction){
            this.availableActionsByPlayer = {
                [index]: {
                    canTsumo: canTsumoWin,
                    canRiichi: canRiichiNow,
                    riichiCandidates: canRiichiNow ? getRiichiCandidates(this, index) : [],
                    canKan: selfCall.canKan,
                    kanCandidates: selfCall.candidates,
                    canNorth: canNorthNow
                }
            };

            console.log(`[WaitUser: checkDrawTileStep] プレイヤー${index}:\n${canTsumoWin ? "ツモ和了できる\n" : ""}${canRiichiNow ? "立直できる\n" : ""}${selfCall.canKan ? "カンできる\n" : ""}${canNorthNow ? "北抜きできる" : ""}`, "color: #ff4794;");

        // 表示できるものがなければそのまま打牌へ
        } else {
            this.availableActionsByPlayer = {};
        }

        this.broadcastGameState();

        this.state = "Discard";
        this.step();
    }

    // ----------
    // Discard
    // ----------
    onDiscard(tileIndex){

        const p = this.players[this.turn];
        
        // 一発フラグが残っていたが和了しなかった場合
        if(p.isRiichi && p.isIppatsu){
            p.isIppatsu = false;
        } 

        // 選択した牌を手牌から切り離して捨て牌に入れる
        const [discardTile] = p.hand.splice(tileIndex, 1);
        p.discards.push(discardTile);
        this.lastDiscarder = this.turn;

        // 立直宣言時の処理
        if(p.isWaitingRiichi){
            p.isWaitingRiichi = false;
            p.isRiichi = true;
            p.riichiTurn = this.turnCount;
            p.riichiTile = discardTile;

            // 供託を支払う
            p.score -= 1000;
            this.kyotaku += 1;

            p.isIppatsu = true;

            if(this.turnCount === 1 && this.isFirstTurn){
                p.isDoubleRiichi = true;
            }
        }

        this.availableActionsByPlayer = {};

        // ツモ牌情報を消去
        p.pendingDraw = null;

        // 打牌後の手牌で並び替える
        this.sortHand(this.turn);


        // 捨て牌情報を保存
        const discardInfo = {
            discardTile,
            discarderIndex: this.turn
        };
        p.pendingDiscard = discardInfo;

        // 捨て牌によるフリテンを確認
        isTenpaiNow(this, this.turn);
        checkDiscardFuriten(this, this.turn);

        return discardInfo;
    }

    discardStep(tileIndex = null){
        if(this.state !== "Discard"){
            console.log("%c[Reject: discardStep] 打牌できるタイミングではない", "color: #e44848;");
            return;
        }

        const p = this.players[this.turn];

        // 立直者はツモ切りする
        if(p.isRiichi && tileIndex === null){
            tileIndex = p.hand.length - 1;
        }

        // 一度Discardステートに入り、returnして打牌選択を待つ
        if(tileIndex === null){
            this.broadcastGameState();
            console.log("%c[WaitUser: discardStep] 打牌待ち", "color: #ff4794;");
            return;
        }

        // 捨てる牌が選択されたなら打牌する
        this.onDiscard(tileIndex);

        // 必ず捨て牌を描画させてから次のステートへ
        this.broadcastGameState();

        this.state = "CheckDiscardTile";
        this.step();
    }


    // ----------
    // CheckDiscardTile
    // ----------
    onCheckDiscardTile(discardTile, discarderIndex){

        // ロン和了可能なプレイヤーの配列
        const ronWinners = [];

        for(let i = 0; i < this.players.length; i++){

            // 打牌したプレイヤーには判定を行わない
            if(i === discarderIndex) continue;

            const p = this.players[i];

            // 捨て牌が自分の待ち牌に含まれているかを調べる
            const isWaiting = p.isTenpai && p.waitingTiles.some(
                w => sameTile(w, discardTile)
            );

            if(!isWaiting) continue;

            // フリテンならロンできない
            if(p.isFuriten){
                console.log(`%c[CheckDiscardTile: onCheckDiscardTile] プレイヤー${i}: フリテンのためロンできない`, "color: #4b88c2;");
                continue;
            }

            // ロン和了成立時
            const tempHand = [...p.hand, discardTile];

            // ドラをopenDoraCountの分だけ開け、裏ドラは立直していたならドラと同じだけ開ける
            const openDora = this.doraIndicators.slice(0, this.openDoraCount);
            const uraDora = p.isRiichi ? this.uraIndicators.slice(0, this.openDoraCount) : [];

            // 役判定
            const result = judgeYaku(
                p,
                tempHand,
                discardTile,
                false,
                p.wind,
                this.round,
                openDora,
                uraDora,
                this.wallIndex >= this.wall.length
            );

            if(result && result.han > 0){

                ronWinners.push({
                    winnerIndex: i,
                    discarderIndex,
                    discardTile,
                    yakuResult: result
                });
            }
        }

        return {
            isRonWin: ronWinners.length > 0,
            discardTile,
            discarderIndex,
            winners: ronWinners
        };
    }

    checkDiscardTileStep(){

        console.log("%c[CheckDiscardTile: checkDiscardTileStep] 開始", "color: #4b88c2;");

        const discardPlayer = this.players[this.lastDiscarder];
        const pending = discardPlayer.pendingDiscard;

        // 前回のCheckDiscardTileステートによる判定結果をリセットする
        this.availableActionsByPlayer ??= {};
        this.players.forEach(p => {
            p.canCallRon = false;
            p.ronResult = null;
        });

        // 捨て牌でロンできるプレイヤーがいるか判定
        const { discardTile, discarderIndex } = pending;
        const ronResult = this.onCheckDiscardTile(discardTile, discarderIndex);

        if(ronResult.isRonWin){

            ronResult.winners.forEach(w => {

                // ロン可能プレイヤーにロン和了情報をセット
                const winnerPlayer = this.players[w.winnerIndex];
                winnerPlayer.canCallRon = true;
                winnerPlayer.ronResult = w;

                // ロンボタンを表示可能にする
                this.availableActionsByPlayer[w.winnerIndex] ??= {};
                this.availableActionsByPlayer[w.winnerIndex].canRon = true;
            });
        }

        // ポン・大明槓可能かを判定
        for(let i = 0; i < this.players.length ; i++){

            if(i === discarderIndex) continue;

            const callData = canCallForOpponent(this, i);
            if(callData.canPon || callData.canKan){
                this.availableActionsByPlayer[i] ??= {};
                this.availableActionsByPlayer[i].canPon = callData.canPon;
                this.availableActionsByPlayer[i].canKan = callData.canDaiminkan;
                this.availableActionsByPlayer[i].kanCandidates = callData.candidates ?? [];
                this.availableActionsByPlayer[i].callTile = callData.tile;
            }
        }

        this.state = "WaitCall";
        this.step();

        console.log("%c[WaitUser: checkDiscardTileStep] ロン・ポン・カン・北抜き待ち", "color: #ff4794;");
    }

    // ----------
    // WaitCall
    // ----------
    callStep(){

        //
        //  WaitCallでは、Discardステートターンプレイヤーが捨てた牌に対して
        //  ほかのプレイヤーからのアクションを待つ
        //
        //  ・ロン、ポン、大明槓  を宣言可能
        //  ・複数のプレイヤーから同時にアクションがある場合、応答の種類による優先順位に沿って処理する
        //
        //  ・カンドラは副露者の打牌成立時、またはその捨て牌による副露の成立時にめくる
        //
        //
        
        // 表示できるアクションボタンがあるか判定
        const hasAnyAction = Object.values(this.availableActionsByPlayer ?? {}).some(
            actions => actions && (actions.canRon || actions.canPon || actions.canKan)
        );

        // 表示できる人がいなければNextTurnへ
        if(!hasAnyAction){

            // カンドラのフラグがあるならめくる（副露者の打牌成立時）
            if(this.pendingKanDora){
                addKanDora(this);
                this.pendingKanDora = false;
            }
            this.state = "NextTurn";
            this.step();
            return;
        }

        this.broadcastGameState();

    }

    // アクションボタンの応答結果を記録する
    recordCallResponse(playerIndex, actionType){

        // 記録してリセットする
        this.callResponses[playerIndex] = actionType;
        this.availableActionsByPlayer[playerIndex] = {};

        // まだアクションボタンに応答していないプレイヤーがいるか調べる
        const hasPendingResponse = Object.values(this.availableActionsByPlayer ?? {}).some(
            actions => actions && (actions.canRon || actions.canPon || actions.canKan)
        );

        // いるなら再び待機させる
        if(hasPendingResponse){
            this.broadcastGameState();
            return;
        }

        // 全員が応答したら各ボタン押下時の処理へ
        this.resolveCallResponses();

    }

    // 応答結果を優先度順に処理する
    resolveCallResponses(){

        //
        //  複数プレイヤーからアクションがあったとき優先度に応じて順に処理する
        //
        //  1. ロン
        //  2. ポン・大明槓（同時に起こりえないためこれらの優先度に差はない）
        //  3. スキップ
        //
        //  ・ロン同士ではダブロンが発生する
        //  ・ロンと ポン / 大明槓 が同時に宣言された場合、ロンのみが有効となる
        //  ・スキップはロンやポン・大明槓を拒否するためのアクションとなるため、いずれかの応答が必ず発生する
        //
        //  ・カンドラのフラグがある（カン宣言者の最初の捨て牌による副露）ならポン・大明槓の際にめくる
        //

        // 全員の応答結果を取得
        const responses = this.callResponses;

        // リセットする
        this.callResponses = {};
        this.availableActionsByPlayer = {};

        // ----------
        // ロン
        // ----------
        const discarderIndex = this.lastDiscarder;
        const ronOrder = [1, 2]
            .map(offset => (discarderIndex + offset) % this.players.length)
            .filter(index => responses[index] === "ron");

        if(ronOrder.length > 0){
            // 各宣言者について点数授受を行う
            ronOrder.forEach(winnerIndex => {
                const winnerPlayer = this.players[winnerIndex];
                this.ronPayment(winnerPlayer.ronResult);
            });

            return;

        }


        // ----------
        // ポン・大明槓（ロン宣言者がいない場合）
        // ----------

        // カンドラのフラグがあるならめくる
        if(this.pendingKanDora){
            addKanDora(this);
            this.pendingKanDora = false;
        }
        for(let i = 0; i < this.players.length; i++){
            if(responses[i] === "pon"){

                // ポン処理
                const result = onPon(this, i);
                if(result){
                    this.broadcastGameState();
                    this.step();
                }
                return;
            }

            if(responses[i] === "kan"){

                // 大明槓処理
                const result = onDaiminkan(this, i);
                if(result){
                    this.broadcastGameState();
                    this.step();
                }
                return;
            }
        }

        // スキップなら次のターンへ
        this.state = "NextTurn";
        this.step();

    }


    // ----------
    // NextTurn
    // ----------
    onNextTurn(){

        // ツモ牌がない（流局）
        if(this.wallIndex >= this.wall.length){

            const parentTenpai = isTenpaiNow(this, this.dealer);

            const nextRoundArgs = {
                renchan: parentTenpai,
                winnerIndex: null,
                winPayload: null,
                isDraw: true
            };

            this.state = "EndRound";
            this.broadcastGameState({ nextRoundArgs });
            return;
        }

        this.turn = (this.turn + 1) % this.players.length;
        this.state = "TurnStart";
        this.step();
    }


    // ----------
    // 点数授受
    // ----------
    // ツモ
    tsumoPayment(tsumoResult){

        console.log("%c[CheckDrawTile: tsumoPayment] 開始", "color: #4b88c2;");

        const { winnerIndex, yakuResult } = tsumoResult;
        const p = this.players[winnerIndex];

        const renchan = (winnerIndex === this.dealer);
        const gainScore = calcScore(
            this,
            winnerIndex,
            null,
            yakuResult.han,
            yakuResult.fu
        );

        console.log(`%c[CheckDrawTile: tsumoPayment] プレイヤー${winnerIndex} ツモ
            han= ${yakuResult.han}
            fu= ${yakuResult.fu}
            yaku= ${yakuResult.yakuList.join(" / ")}
            score= ${gainScore}`, "color: #4b88c2;");

        this.lastWinResult = {
            type: "tsumo",
            winnerIndex,
            discarderIndex: null,
            han: yakuResult.han,
            fu: yakuResult.fu,
            yakuList: yakuResult.yakuList,
            score: gainScore,
            uraIndicators: p.isRiichi ? this.uraIndicators.slice(0, this.openDoraCount) : []
        };

        // ツモ和了判定用の一時データを消去
        p.pendingDraw = null;
        p.tsumoResult = null;
        this.availableActionsByPlayer = {};

        // 和了結果
        const winPayload = {
            type: "tsumo", // ツモの場合は "tsumo"
            winnerIndex,
            han: yakuResult.han,
            fu: yakuResult.fu,
            yakuList: yakuResult.yakuList,
            score: gainScore
        };

        // 次局に渡すデータ
        const nextRoundArgs = {
            renchan,       // 和了者が親か（連荘するか）
            winnerIndex,   // 和了者のインデックス
            winPayload,    // 和了結果
            isDraw: false  // 流局か
        };
        this.state = "EndRound";
        this.broadcastGameState({ nextRoundArgs });
    }

    // ロン
    ronPayment(ronResult){

        console.log("%c[ChecDiscardTile: ronPayment] 開始", "color: #4b88c2;");

        const { winnerIndex, discarderIndex, yakuResult } = ronResult;
        const winnerPlayer = this.players[winnerIndex];

        const renchan = (winnerIndex === this.dealer);
        const gainScore = calcScore(
            this,
            winnerIndex,
            discarderIndex,
            yakuResult.han,
            yakuResult.fu
        );

        console.log(`%c[WaitCall: ronPayment] プレイヤー${winnerIndex} ロン
            han= ${yakuResult.han}
            fu= ${yakuResult.fu}
            yaku= ${yakuResult.yakuList.join(" / ")}
            score= ${gainScore}`, "color: #4b88c2;");
            
        this.lastWinResult = {
            type: "ron",
            winnerIndex,
            discarderIndex,
            han: yakuResult.han,
            fu: yakuResult.fu,
            yakuList: yakuResult.yakuList,
            score: gainScore,
            uraIndicators: winnerPlayer.isRiichi ? this.uraIndicators.slice(0, this.openDoraCount) : []
        };

        // ロン和了判定用の一時データを消去
        const discardPlayer = this.players[discarderIndex ?? this.lastDiscarder];
        if(discardPlayer){
            discardPlayer.pendingDiscard = null;
        }

        // フラグや一時データをリセット
        this.players.forEach(player => {
            player.canCallRon = false;
            player.ronResult = null;
        });
        this.availableActionsByPlayer = {};

        // 和了結果
        const winPayload = {
            type: "ron",
            winnerIndex,
            han: yakuResult.han,
            fu: yakuResult.fu,
            yakuList: yakuResult.yakuList,
            score: gainScore
        };

        // 次局に渡すデータ
        const nextRoundArgs = {
            renchan,
            winnerIndex,
            winPayload,
            isDraw: false
        };

        this.state = "EndRound";
        this.broadcastGameState({ nextRoundArgs });

    }


// ----------
// NextRound
// ----------
nextRound( args = { renchan, winnerIndex, isDraw }){

    const parent = this.dealer;
    const parentTenpai = isTenpaiNow(this, parent);
    const { renchan, winnerIndex, isDraw } = args;

    // ノーテン罰符
    if(isDraw){
        calcNotenPenalty(this);
    }

    // 飛び終了
    if(this.players.some(p => p.score < 0)){

        this.state = "EndGame";
        this.step();
        return;
    }

    // 南入後は40000点以上のプレイヤーが現れたら即座に終了
    if(this.round >= 2 && this.hasPlayerOver40000()){
        // 保留: 同点のプレイヤーがいる場合の裁定

        this.state = "EndGame";
        this.step();
        return;
    }

    // 本場処理
    if(isDraw){
        // 流局なら積み棒を増やす
        this.honba += 1;
    } else if(winnerIndex === parent){
        // 親の和了なら積み棒を増やす
        this.honba += 1;
    } else {
        // 子の和了なら子が総取りしてリセット
        this.honba = 0;
    }

    // 連荘判定
    const isRenchan =
        renchan                       // renchan = true または
        || winnerIndex === parent     // 和了者が親である または
        || (isDraw && parentTenpai);  // 親が聴牌して流局

    const isEast3 = (this.round === 1 && this.kyoku === 3);

    if(isRenchan){
        // オーラス終了時親が40000点以上ならあがりやめ・聴牌やめできる
        if(isEast3 && this.players[parent].score >= 40000){
            this.state = "EndGame";
            this.step();
            return;
        }

        // 連荘なら親を変えずに次の局へ
        this.startNewHand();
        return;
    }

    if(isEast3){

        // オーラス終了時40000点以上のプレイヤーがいるなら終了
        if(this.hasPlayerOver40000()){

            this.state = "EndGame";
            this.step();
            return;
        }

        // いなければ南入
        this.round = 2;
        this.kyoku = 1;
        this.dealer = (this.dealer + 1) % 3;
        this.startNewHand();
        return; 
    }

    // 通常の局終了
    this.dealer = (this.dealer + 1) % 3;
    this.kyoku += 1;

    // 南3局終了時にも40000点以上のプレイヤーがいないなら強制終了(西入はしない)
    if(this.round === 2 && this.kyoku > 3){
        this.state = "EndGame";
        this.step();
        return;
    }

    this.startNewHand();
}

// 保留: 同点のプレイヤーがいる場合の裁定
hasPlayerOver40000(){
    return this.players.some(p => p.score >= 40000);
}

rotatePlayerWinds() {
    const windMap = { 0: 1, 1: 2, 2: 3 };
    for (let i = 0; i < this.players.length; i++) {
        const relativePos = (i - this.dealer + 3) % 3;
        this.players[i].wind = windMap[relativePos];
    }
}
    // ----------
    // デバッグ用: 手牌の作成
    // ----------
presetHand(index = 0) {
    const targetSpecs = [
        { suit: "pin", value: 1, red: false },
        { suit: "pin", value: 1, red: false },
        { suit: "pin", value: 2, red: false },
        { suit: "pin", value: 2, red: false },
        { suit: "pin", value: 3, red: false },
        { suit: "pin", value: 3, red: false },
        { suit: "sou", value: 4, red: false },
        { suit: "sou", value: 4, red: false },
        { suit: "sou", value: 4, red: false },
        { suit: "dragon", value: 1, red: false },
        { suit: "dragon", value: 1, red: false },
        { suit: "dragon", value: 1, red: false },
        { suit: "dragon", value: 1, red: false },
    ];

    const p = this.players?.[index];
    if (!p) return false;

    const usedWallIndices = new Set();
    const replacedHandIndices = new Set();
    const nextHand = [...p.hand];

    // 1. 山の未ツモ部分から取れる牌だけを探して、該当スロットを置き換える
    for (let i = 0; i < targetSpecs.length && i < nextHand.length; i++) {
        const spec = targetSpecs[i];

        const foundIndex = this.wall.findIndex((tile, wallIdx) =>
            wallIdx >= this.wallIndex &&
            !usedWallIndices.has(wallIdx) &&
            tile &&
            tile.suit === spec.suit &&
            tile.value === spec.value &&
            (spec.red === undefined || tile.red === spec.red)
        );

        if (foundIndex === -1) {
            console.log(
                `%c[presetHand] スロット${i}の ${spec.suit}:${spec.value} は山に不足しているためそのまま残す`,
                "color: #e44848;"
            );
            continue;
        }

        usedWallIndices.add(foundIndex);
        replacedHandIndices.add(i);
        nextHand[i] = this.wall[foundIndex];
    }

    // 2. 置き換えられた元の手牌を、未ツモの山へ戻す
    let returnCursor = this.wallIndex;
    for (const handIdx of replacedHandIndices) {
        const oldTile = p.hand[handIdx];
        while (returnCursor < this.wall.length && usedWallIndices.has(returnCursor)) {
            returnCursor++;
        }
        if (returnCursor < this.wall.length) {
            this.wall[returnCursor] = oldTile;
            returnCursor++;
        }
    }

    // 3. 山から抜き取った牌を除去し、更新した手牌を反映
    this.wall = this.wall.filter((tile, wallIdx) =>
        wallIdx < this.wallIndex || !usedWallIndices.has(wallIdx)
    );
    p.hand = nextHand;

    this.sortHand(index);
    console.log(
        `%c[presetHand] プレイヤー${index}の手牌を更新（置き換え: ${replacedHandIndices.size}/${targetSpecs.length}枚）`,
        "color: #4b88c2;"
    );
    return true;
}
    

    // ----------
    // デバッグ用: 次の自分のツモ牌を指定する
    // ----------
    nextDrawSelect(suit, value, red = false){

        // 次の自分のツモ牌のwallIndexは現在のwallIndexの2つ先になる
        const offset = 2;
        const targetIndex = this.wallIndex + offset;

        // マイナスもしくは山の長さ以上へのアクセスは禁止
        if(targetIndex < 0 || targetIndex >= this.wall.length){
            console.log("%c[Reject: nextDrawSelect] 山の範囲外", "color: #e44848;");
            return false;
        }
    
        const foundIndex = this.wall.findIndex(
            (tile, index) => 
                index >= this.wallIndex &&
            tile &&
            tile.suit === suit &&
            tile.value === value &&
            (red === undefined || tile.red === red)
        );

        // 指定した牌が山に残っていなかった場合
        if(foundIndex === -1){
            console.log(`%c[Reject: nextDrawSelect] 山にsuit: ${suit}, value: ${value}となる牌が見つからない`, "color: #e44848;");
            return false;
        }
        
        // 牌を入れかえる
        [this.wall[targetIndex], this.wall[foundIndex]] = 
        [this.wall[foundIndex], this.wall[targetIndex]];

        console.log(`[nextDrawSelect] 次のツモ牌を${JSON.stringify(this.wall[targetIndex])}に設定, "color: #4b88c2;`);
        return true;

    }
//
// 保留: 和了結果を通知して確認を待つ
//
onAckNextRound(playerIndex) {
  if (this.state !== "NextRound") return;

  this.nextRoundAcks.add(playerIndex);

  // 3人全員が確認したら次局へ進める
  if (this.nextRoundAcks.size >= this.players.length) {
    this.nextRoundAcks.clear();
    this.nextRound();
  }
}
}



