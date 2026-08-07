"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  CARDS,
  acceptCurse,
  buyItem,
  createGame,
  currentPlayer,
  draw,
  playCard,
  rejectCurse,
  resolveForbidden,
  type Card,
  type GameState,
  type ShopItem,
} from "../lib/game";

const SHOP: { item: ShopItem; price: number; name: string; detail: string }[] = [
  { item: "exchange", price: 2, name: "운명 교환권", detail: "손패 새로 받기" },
  { item: "ward", price: 3, name: "보호 부적", detail: "다음 피해 −1" },
  { item: "heal", price: 4, name: "회복 물약", detail: "체력 +2" },
  { item: "finisher", price: 5, name: "종결 주문", detail: "2명 생존 시 상대 피해 1" },
];

const cardDescription = (card: Card) => {
  const definition = CARDS[card.type];
  if (definition.kind === "curse") return `피해 ${definition.damage} · 거부 ${definition.rejectCost}`;
  if (definition.kind === "forbidden") return `주사위 도박 · 거부 ${definition.rejectCost}`;
  if (definition.kind === "seal") return "다음 저주 거부 비용 +2";
  return "상대 토큰 최대 2개 강탈";
};

function GameCard({ card, selected = false, onSelect }: { card: Card; selected?: boolean; onSelect?: () => void }) {
  const definition = CARDS[card.type];
  const content = (
    <>
      <span className="card-symbol">{definition.symbol}</span>
      <strong>{definition.name}</strong>
      <small>{cardDescription(card)}</small>
    </>
  );
  const className = `game-card ${definition.kind}${selected ? " selected" : ""}`;
  return onSelect ? <button type="button" className={className} onClick={onSelect}>{content}</button> : <article className={className}>{content}</article>;
}

export default function Home() {
  const [playerCount, setPlayerCount] = useState(3);
  const [names, setNames] = useState(["", "", ""]);
  const [game, setGame] = useState<GameState | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [turnRevealed, setTurnRevealed] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  };

  const act = (action: (state: GameState) => void) => {
    if (!game) return;
    const beforeId = currentPlayer(game).id;
    try {
      action(game);
      setSelectedCardId(null);
      if (game.phase === "turn" && currentPlayer(game).id !== beforeId) setTurnRevealed(false);
      setGame({ ...game, players: [...game.players], log: [...game.log] });
    } catch (error) {
      notify(error instanceof Error ? error.message : "행동을 처리하지 못했습니다.");
    }
  };

  const changePlayerCount = (count: number) => {
    setPlayerCount(count);
    setNames((current) => Array.from({ length: count }, (_, index) => current[index] ?? ""));
  };

  const startGame = (event: FormEvent) => {
    event.preventDefault();
    setGame(createGame(names.map((name, index) => name || `마법사 ${index + 1}`)));
    setTurnRevealed(false);
  };

  if (!game) {
    return (
      <main>
        <section className="setup">
          <p className="eyebrow">CURSE RELAY · LOCAL PROTOTYPE</p>
          <h1>저주를 넘겨.<br /><em>값은 누군가 치른다.</em></h1>
          <p className="setup-copy">약한 저주는 받아 토큰을 챙기고, 치명적인 저주는 다음 사람에게 미루세요. 마지막 마법사만 살아남습니다.</p>

          <form className="setup-card" onSubmit={startGame}>
            <label>
              플레이어 수
              <select value={playerCount} onChange={(event) => changePlayerCount(Number(event.target.value))}>
                <option value={3}>3명</option>
                <option value={4}>4명</option>
                <option value={5}>5명</option>
              </select>
            </label>
            <div className="name-fields">
              {names.map((name, index) => (
                <label key={index}>
                  플레이어 {index + 1}
                  <input
                    value={name}
                    placeholder={`마법사 ${index + 1}`}
                    maxLength={12}
                    onChange={(event) => setNames((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.value : value))}
                  />
                </label>
              ))}
            </div>
            <button className="primary" type="submit">저주의 밤 시작</button>
          </form>
        </section>
      </main>
    );
  }

  const player = currentPlayer(game);
  const isTurn = game.phase === "turn";
  const aliveCount = game.players.filter(({ alive }) => alive).length;
  const pending = game.pendingCurse;
  const pendingTarget = pending ? game.players.find(({ id }) => id === pending.targetId)! : null;
  const pendingDefinition = pending ? CARDS[pending.card.type] : null;
  const winner = game.players.find(({ id }) => id === game.winnerId);

  return (
    <main>
      <section className="game" aria-live="polite">
        <header className="game-header">
          <div><p className="eyebrow">CURSE RELAY</p><h2>저주 돌려막기</h2></div>
          <div className="deck-count"><span>{game.deck.length}</span><small>남은 카드</small></div>
        </header>

        <div className="players">
          {game.players.map((item) => {
            const canTarget = Boolean(selectedCardId && item.alive && item.id !== player.id);
            return (
              <button
                type="button"
                key={item.id}
                className={`player${item.id === player.id ? " active" : ""}${!item.alive ? " dead" : ""}`}
                disabled={!canTarget}
                onClick={() => selectedCardId && act((state) => playCard(state, selectedCardId, item.id))}
              >
                <span className="player-name">{item.name}</span>
                <span className="stats">
                  <b>♥ {item.hp}</b><b>◉ {item.tokens}</b>
                  {item.ward && <b title="보호 부적: 다음 피해 −1">◈</b>}
                  {item.seal && <b className="seal-status" title="거부 봉인: 다음 저주 거부 비용 +2" aria-label="거부 봉인 상태">⊘</b>}
                </span>
              </button>
            );
          })}
        </div>

        <div className="table-layout">
          <aside className="log-panel">
            <h3>밤의 기록</h3>
            <ol>{game.log.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}</ol>
          </aside>

          <section className="stage">
            {game.phase === "finished" && winner ? (
              <>
                <p className="eyebrow">THE CURSE ENDS</p><div className="winner-mark">✦</div>
                <h2>{winner.name} 승리</h2><p>마지막까지 저주를 견뎠습니다.</p>
                <button className="primary" type="button" onClick={() => setGame(null)}>다시 시작</button>
              </>
            ) : pending && pendingTarget && pendingDefinition ? (
              <>
                <GameCard card={pending.card} />
                <div className="curse-pot">쌓인 토큰 ◉ {pending.tokens}</div>
                <h2>{pendingTarget.name} 님의 선택</h2>
                <div className="stage-actions">
                  {game.phase === "curse" ? (
                    <>
                      <button className="primary danger" type="button" onClick={() => act(acceptCurse)}>저주 받기</button>
                      {"rejectCost" in pendingDefinition && (
                        <button
                          type="button"
                          disabled={pendingTarget.tokens < pendingDefinition.rejectCost + (pendingTarget.seal ? 2 : 0)}
                          onClick={() => act(rejectCurse)}
                        >
                          토큰 {pendingDefinition.rejectCost + (pendingTarget.seal ? 2 : 0)}개로 넘기기
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => act((state) => resolveForbidden(state, "safe"))}>안전하게 피해 2</button>
                      <button className="primary danger" type="button" onClick={() => act((state) => resolveForbidden(state, "gamble"))}>주사위에 맡기기</button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="sigil">◇</div><p className="eyebrow">CURRENT TURN</p><h2>{player.name}</h2>
                <p>{game.hasDrawn ? "카드를 골라 대상을 지정하세요." : "카드를 뽑거나 상점을 이용하세요."}</p>
              </>
            )}
          </section>

          <aside className="shop-panel">
            <div className="panel-heading"><div><p className="eyebrow">ONE PURCHASE / TURN</p><h3>밤의 상점</h3></div><span>◉</span></div>
            {SHOP.map(({ item, price, name, detail }) => (
              <button
                type="button"
                key={item}
                disabled={!isTurn || !turnRevealed || game.hasDrawn || (item === "finisher" && aliveCount !== 2)}
                onClick={() => act((state) => buyItem(state, item))}
              >
                <b>{price}</b><span>{name}<small>{detail}</small></span>
              </button>
            ))}
          </aside>
        </div>

        <section className="hand-panel">
          <div className="turn-copy">
            <p>{game.phase === "finished" ? "게임 종료" : `${player.name}의 손패`}</p>
            <small>{selectedCardId ? "위에서 공격할 대상을 선택하세요." : "카드는 본인 차례에만 공개됩니다."}</small>
          </div>
          <div className="hand">
            {isTurn && turnRevealed && player.hand.map((card) => (
              <GameCard
                key={card.id}
                card={card}
                selected={selectedCardId === card.id}
                onSelect={game.hasDrawn ? () => setSelectedCardId((current) => current === card.id ? null : card.id) : undefined}
              />
            ))}
          </div>
          {isTurn && turnRevealed && !game.hasDrawn && <button className="primary" type="button" onClick={() => act(draw)}>카드 1장 뽑기</button>}
        </section>
      </section>

      {isTurn && !turnRevealed && game.phase !== "finished" && (
        <div className="handoff" role="dialog" aria-modal="true">
          <div><p>기기를 넘겨주세요</p><h2>{player.name} 님의 차례</h2><button className="primary" type="button" onClick={() => setTurnRevealed(true)}>준비됐어요</button></div>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
