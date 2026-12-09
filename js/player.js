// player.js

export class Player {
  constructor(index, isCPU = false) {
    this.index = index;
    this.isCPU = isCPU;

    // -------------------------
    // 手牌・捨て牌・副露
    // -------------------------
    this.hand = [];
    this.discards = [];
    this.melds = []; // { type: "pon" | "ankan" | "daiminkan" | "shominkan", tiles: [...], from }

    // ----------
    // 持ち点
    // ----------
    this.score = 35000;

    // ----------
    // 優先順位
    // ----------
    this.priority = 0;
    //
    // 終局時に得点が同じ場合は、起家基準（東1局の時の席順）で決定する
    //
    // 東（0） → 南（1） → 西（2）
    //

    // -------------------------
    // リーチ関連
    // -------------------------
    this.isMenzen = true;       // 門前
    this.isRiichi = false;      // 立直
    this.isDoubleRiichi = false;// ダブル立直
    this.isIppatsu = false;     // 一発
    this.riichiTurn = null;     // 立直した巡目
    this.riichiTile = null;     // 立直宣言牌

    // -------------------------
    // フリテン関連
    // -------------------------
    this.isFuriten = false;     // 現在フリテンか
    this.furitenType = "none";  // "none" | "discard" | "sameTurn" | "riichi"
    this.missedRon = false;     // リーチ後にロン見逃ししたか

    // -------------------------
    // 聴牌・待ち牌
    // -------------------------
    this.isTenpai = false;      // 聴牌しているか
    this.waitingTiles = [];     // 待ち牌リスト

    // -------------------------
    // カン・北抜き
    // -------------------------
    this.kanCount = 0;          // カンの回数（三槓子判定用）
    this.northCount = 0;        // 北抜きの回数（北ドラ用）

    // ----------
    // ツモ牌・捨て牌
    // ----------
    //
    // ツモ和了やロン和了確認のために一時的に持たせる変数
    //
    // ・自分がツモった牌や捨てた牌を保持し、和了判定が終わったときに消去する
    //
    this.pendingDraw = null;
    this.pendingDiscard = null;

    // ----------
    // 和了フラグ
    // ----------
    this.canCallTsumo = false;
    this.canCallRon = false;

    // ----------
    // 和了結果
    // ----------
    //
    //  Playerインスタンスでは和了判定の結果を保持し、Game側で点数授受処理に渡す
    //
    this.tsumoResult = null;
    this.ronResult = null;

    // ----------
    // 相対点数表示
    // ----------
    this.showRelativeScores = false;

  }

  // -------------------------
  // ツモ
  // -------------------------
  draw(tile) {
    if (!tile) return;
    this.hand.push(tile);
  }

  // -------------------------
  // 打牌
  // -------------------------
  discard(index) {
    const tile = this.hand.splice(index, 1)[0];
    this.discards.push(tile);
    return tile;
  }
}

