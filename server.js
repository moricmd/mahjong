// server.js

import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import { Game } from "./js/game.js";
import { handleRiichi, handleCancelRiichi, handleTsumo, handleRon, handlePon, handleKan, handleNorth, handleSkip } from "./js/handler.js";
import { SocketAddress } from "net";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

let waitingPlayers = [];
let currentGame = null;
const socketSessionMap = new Map();

const pendingRoundAcks = new Map(); // 保留



// ----------
// プレイヤーをシャッフルする
// ----------
function shufflePlayer(array){
    for(let i = array.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
}

// ----------
// サーバー接続時
// ---------
io.on("connection", (socket) => {
    console.log(`ユーザーが接続: ${socket.id}`);

    // ----------
    // joinMatchMaking: マッチングを開始
    // ----------
    socket.on("joinMatchMaking", () => {
        if(waitingPlayers.includes(socket) || socketSessionMap.has(socket.id)){
            return;
        }

        waitingPlayers.push(socket);
        console.log(`プレイヤーを待機中: ${socket.id} （${waitingPlayers.length}/3）`);

        // 待機用メッセージの表示更新
        waitingPlayers.forEach(p => {
            p.emit("playerJoined", waitingPlayers.length);
        });

        // 3人集まったらマッチング成功
        if(waitingPlayers.length === 3){
            console.log("ゲーム開始");

            shufflePlayer(waitingPlayers);            // 接続した順になっているwaitingPlayersの並びを入れ替える
            const roomSockets = [...waitingPlayers];  // マッチングした3人1組を退避してwaitingPlayersを空にする
            waitingPlayers = [];  // 次の接続を待つ

            // Gameインスタンスの作成
            const game = new Game(roomSockets);
            currentGame = game;

            roomSockets.forEach((socket, index) => {
                socketSessionMap.set(socket.id, { game, playerIndex: index });

                // 2.5秒待ってからゲームを開始
                setTimeout(() => {
                    socket.emit("gameStart");
                    console.log(`Socket ID: ${socket.id} -> 割り当てインデックス: ${index}`);  
                }, 2500);
            });
        }
    });

    // ----------
    // playerDiscard: 打牌時
    // ----------
    socket.on("playerDiscard", (payload) => {

        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        const { game, playerIndex } = session;

        if(game.turn !== playerIndex) return;

        const tileIndex = payload?.tileIndex;
        game.discardStep(tileIndex);
        
    });

    // ----------
    // disconnect: 通信切断時
    // ----------
    socket.on("disconnect", () => {
        console.log(`ユーザーが通信を切断した: ${socket.id}`);
        socketSessionMap.delete(socket.id);
        waitingPlayers = waitingPlayers.filter(s => s !== socket);
    });

    // ----------
    // デバッグ用: setNextTile
    // ----------
    socket.on("setNextTile", (suit, value, red = false) => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        const game = session.game;

        game.nextDrawSelect(
            suit,
            value,
            red
        );
    });

    // 
    // 保留: 和了結果をalertで出して次の局へ
    // 
    socket.on("ackNextRound", (nextRoundArgs) => {
    const session = socketSessionMap.get(socket.id);
    if (!session) return;

    const { game, playerIndex } = session;
    if (game.state !== "EndRound") return;

    let entry = pendingRoundAcks.get(game);
    if (!entry) {
        entry = {
        acks: new Set(),
        args: nextRoundArgs ?? { renchan: false, winnerIndex: null, isDraw: false }
        };
        pendingRoundAcks.set(game, entry);
    } else if (nextRoundArgs) {
        entry.args = nextRoundArgs;
    }

    entry.acks.add(playerIndex);

    if (entry.acks.size >= game.players.length) {
        const args = entry.args;
        pendingRoundAcks.delete(game);

        console.log("次の局へ移動: args = ", args);

        game.state = "NextRound";
        game.nextRound(args);
    }
    });
    // ----------
    // アクションボタン押下時の処理: playerXxxx
    // ----------
    // 立直
    socket.on("playerRiichi", () => {
        const session = socketSessionMap.get(socket.id);
        if (!session) return;

        handleRiichi(session.game, session.playerIndex);
    });

    // キャンセル
    socket.on("playerCancelRiichi", () => {
        const session = socketSessionMap.get(socket.id);
        if (!session) return;

        handleCancelRiichi(session.game, session.playerIndex);
    });

    // ツモ
    socket.on("playerTsumo", () => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        handleTsumo(session.game, session.playerIndex);
    });

    // ロン
    socket.on("playerRon", () => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        handleRon(session.game, session.playerIndex);
    });


    // 北抜き
    socket.on("playerNorth", () => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        handleNorth(session.game, session.playerIndex);
    });
    
    // ポン
    socket.on("playerPon", () => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        handlePon(session.game, session.playerIndex);
    });

    // カン
    socket.on("playerKan", (payload) => {
        const session = socketSessionMap.get(socket.id);
        if(!session) return;

        handleKan(session.game, session.playerIndex, payload);
    });

    // スキップ
    socket.on("playerSkip", () => {
        const session = socketSessionMap.get(socket.id);
        if (!session) return;

        handleSkip(session.game, session.playerIndex);
    });   
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`サーバーが起動: http://localhost:${PORT}`);
});