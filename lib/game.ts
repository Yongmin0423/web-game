export const MAX_HP = 5;
export const MAX_TOKENS = 10;

export const CARDS = {
  small: { name: "작은 저주", symbol: "◇", kind: "curse", damage: 1, rejectCost: 2, count: 10 },
  strong: { name: "강한 저주", symbol: "◆", kind: "curse", damage: 2, rejectCost: 3, count: 6 },
  doom: { name: "파멸의 저주", symbol: "✦", kind: "curse", damage: 3, rejectCost: 4, count: 3 },
  forbidden: { name: "금단 주문", symbol: "⚄", kind: "forbidden", rejectCost: 2, count: 3 },
  swap: { name: "거부 봉인", symbol: "⊘", kind: "seal", count: 4 },
  steal: { name: "토큰 강탈", symbol: "◉", kind: "steal", count: 4 },
} as const;

export type CardType = keyof typeof CARDS;
export type Phase = "turn" | "curse" | "forbidden" | "finished";
export type ShopItem = "exchange" | "ward" | "heal" | "finisher";
type Random = () => number;

export interface Card {
  id: string;
  type: CardType;
}

export interface Player {
  id: string;
  name: string;
  hp: number;
  tokens: number;
  ward: boolean;
  seal: boolean;
  alive: boolean;
  hand: Card[];
}

export interface PendingCurse {
  card: Card;
  sourceId: string;
  targetId: string;
  tokens: number;
}

export interface GameState {
  players: Player[];
  deck: Card[];
  discard: Card[];
  currentIndex: number;
  phase: Phase;
  hasDrawn: boolean;
  pendingCurse: PendingCurse | null;
  endAfterTurn: boolean;
  winnerId: string | null;
  log: string[];
}

const shuffle = (cards: Card[], random: Random) => {
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
};

const buildDeck = (random: Random) => shuffle(
  (Object.entries(CARDS) as [CardType, (typeof CARDS)[CardType]][]).flatMap(([type, card]) =>
    Array.from({ length: card.count }, (_, index) => ({ id: `${type}-${index}`, type })),
  ),
  random,
);

export function createGame(names: string[], random: Random = Math.random): GameState {
  if (names.length < 3 || names.length > 5) throw new Error("플레이어는 3~5명이어야 합니다.");
  const deck = buildDeck(random);
  const players = names.map((name, index): Player => ({
    id: `p${index + 1}`,
    name: name.trim() || `마법사 ${index + 1}`,
    hp: MAX_HP,
    tokens: 5,
    ward: false,
    seal: false,
    alive: true,
    hand: [deck.pop()!],
  }));

  return {
    players,
    deck,
    discard: [],
    currentIndex: Math.floor(random() * players.length),
    phase: "turn",
    hasDrawn: false,
    pendingCurse: null,
    endAfterTurn: false,
    winnerId: null,
    log: ["저주의 밤이 시작되었습니다."],
  };
}

export const currentPlayer = (state: GameState) => state.players[state.currentIndex]!;

const requireTurn = (state: GameState) => {
  if (state.phase !== "turn") throw new Error("지금은 일반 행동을 할 수 없습니다.");
  return currentPlayer(state);
};

const nextAliveIndex = (state: GameState, fromIndex: number) => {
  for (let offset = 1; offset <= state.players.length; offset += 1) {
    const index = (fromIndex + offset) % state.players.length;
    if (state.players[index]!.alive) return index;
  }
  return fromIndex;
};

const addLog = (state: GameState, message: string) => {
  state.log.unshift(message);
  state.log = state.log.slice(0, 8);
};

const finishByScore = (state: GameState, random: Random) => {
  const alive = state.players.filter((player) => player.alive);
  const bestHp = Math.max(...alive.map((player) => player.hp));
  let tied = alive.filter((player) => player.hp === bestHp);
  const bestTokens = Math.max(...tied.map((player) => player.tokens));
  tied = tied.filter((player) => player.tokens === bestTokens);

  while (tied.length > 1) {
    const rolls = tied.map((player) => ({ player, roll: Math.floor(random() * 6) + 1 }));
    const high = Math.max(...rolls.map(({ roll }) => roll));
    tied = rolls.filter(({ roll }) => roll === high).map(({ player }) => player);
  }

  state.phase = "finished";
  state.winnerId = tied[0]!.id;
  addLog(state, `덱이 소진되어 ${tied[0]!.name} 님이 판정승했습니다.`);
};

const finishIfWon = (state: GameState) => {
  const alive = state.players.filter((player) => player.alive);
  if (alive.length !== 1) return false;
  state.phase = "finished";
  state.winnerId = alive[0]!.id;
  addLog(state, `${alive[0]!.name} 님이 마지막 생존자가 되었습니다.`);
  return true;
};

const endTurn = (state: GameState, random: Random) => {
  if (finishIfWon(state)) return;
  if (state.endAfterTurn) {
    finishByScore(state, random);
    return;
  }
  state.currentIndex = nextAliveIndex(state, state.currentIndex);
  state.phase = "turn";
  state.hasDrawn = false;
};

const drawCard = (state: GameState, player: Player) => {
  const card = state.deck.pop();
  if (!card) throw new Error("남은 카드가 없습니다.");
  player.hand.push(card);
  if (state.deck.length === 0) state.endAfterTurn = true;
};

const targetPlayer = (state: GameState, targetId: string, actorId: string) => {
  const target = state.players.find((player) => player.id === targetId && player.alive);
  if (!target || target.id === actorId) throw new Error("다른 생존자를 선택하세요.");
  return target;
};

const applyDamage = (state: GameState, player: Player, amount: number) => {
  let damage = amount;
  if (player.ward && damage > 0) {
    damage -= 1;
    player.ward = false;
    addLog(state, `${player.name} 님의 보호 부적이 피해를 줄였습니다.`);
  }
  player.hp = Math.max(0, player.hp - damage);
  if (player.hp === 0) {
    player.alive = false;
    player.tokens = 0;
    player.ward = false;
    player.seal = false;
    state.discard.push(...player.hand);
    player.hand = [];
    addLog(state, `${player.name} 님이 탈락했습니다.`);
  }
};

export function draw(state: GameState) {
  const player = requireTurn(state);
  if (state.hasDrawn) throw new Error("이미 카드를 뽑았습니다.");
  drawCard(state, player);
  state.hasDrawn = true;
  addLog(state, `${player.name} 님이 카드를 뽑았습니다.`);
}

export function playCard(state: GameState, cardId: string, targetId: string, random: Random = Math.random) {
  const player = requireTurn(state);
  if (!state.hasDrawn) throw new Error("먼저 카드를 뽑으세요.");
  const index = player.hand.findIndex((card) => card.id === cardId);
  if (index < 0) throw new Error("보유하지 않은 카드입니다.");
  const card = player.hand[index]!;
  const definition = CARDS[card.type];
  const target = targetPlayer(state, targetId, player.id);
  if (definition.kind === "seal" && target.seal) throw new Error("이미 거부 봉인이 걸린 대상입니다.");
  player.hand.splice(index, 1);

  if (definition.kind === "curse" || definition.kind === "forbidden") {
    state.phase = "curse";
    state.pendingCurse = { card, sourceId: player.id, targetId: target.id, tokens: 0 };
    addLog(state, `${player.name} 님이 ${target.name} 님에게 ${definition.name}를 보냈습니다.`);
    return;
  }

  state.discard.push(card);
  if (definition.kind === "seal") {
    target.seal = true;
    addLog(state, `${player.name} 님이 ${target.name} 님에게 거부 봉인을 걸었습니다.`);
  } else {
    const stolen = Math.min(2, target.tokens, MAX_TOKENS - player.tokens);
    if (stolen > 0) {
      target.tokens -= stolen;
      player.tokens += stolen;
      addLog(state, `${player.name} 님이 ${target.name} 님의 토큰 ${stolen}개를 강탈했습니다.`);
    } else {
      addLog(state, "강탈할 수 있는 토큰이 없었습니다.");
    }
  }
  endTurn(state, random);
}

export function buyItem(state: GameState, item: ShopItem, random: Random = Math.random) {
  const player = requireTurn(state);
  if (state.hasDrawn) throw new Error("카드를 뽑은 뒤에는 상점을 이용할 수 없습니다.");
  const prices: Record<ShopItem, number> = { exchange: 2, ward: 3, heal: 4, finisher: 5 };
  if (player.tokens < prices[item]) throw new Error("토큰이 부족합니다.");
  if (item === "ward" && player.ward) throw new Error("이미 보호 부적이 있습니다.");
  if (item === "heal" && player.hp === MAX_HP) throw new Error("체력이 이미 가득 찼습니다.");
  if (item === "exchange" && state.deck.length === 0) throw new Error("교환할 카드가 없습니다.");
  if (item === "finisher" && state.players.filter(({ alive }) => alive).length !== 2) {
    throw new Error("종결 주문은 생존자가 2명일 때만 사용할 수 있습니다.");
  }

  player.tokens -= prices[item];
  if (item === "exchange") {
    state.discard.push(...player.hand);
    player.hand = [];
    drawCard(state, player);
    addLog(state, `${player.name} 님이 운명 교환권을 사용했습니다.`);
  } else if (item === "ward") {
    player.ward = true;
    addLog(state, `${player.name} 님이 보호 부적을 장착했습니다.`);
  } else if (item === "heal") {
    const healed = Math.min(2, MAX_HP - player.hp);
    player.hp += healed;
    addLog(state, `${player.name} 님이 체력 ${healed}을 회복했습니다.`);
  } else {
    const target = state.players.find(({ alive, id }) => alive && id !== player.id)!;
    applyDamage(state, target, 1);
    addLog(state, `${player.name} 님이 종결 주문으로 ${target.name} 님에게 피해 1을 주었습니다.`);
  }
  endTurn(state, random);
}

export function rejectCurse(state: GameState) {
  if (state.phase !== "curse" || !state.pendingCurse) throw new Error("거부할 저주가 없습니다.");
  const pending = state.pendingCurse;
  const player = state.players.find(({ id }) => id === pending.targetId)!;
  const definition = CARDS[pending.card.type];
  const rejectCost = ("rejectCost" in definition ? definition.rejectCost : 0) + (player.seal ? 2 : 0);
  if (player.tokens < rejectCost) throw new Error("거부 토큰이 부족합니다.");

  player.tokens -= rejectCost;
  pending.tokens += rejectCost;
  player.seal = false;
  const playerIndex = state.players.findIndex(({ id }) => id === player.id);
  pending.targetId = state.players[nextAliveIndex(state, playerIndex)]!.id;
  addLog(state, `${player.name} 님이 토큰 ${rejectCost}개를 내고 저주를 넘겼습니다.`);
}

const completeCurse = (state: GameState, damage: number, random: Random) => {
  const pending = state.pendingCurse!;
  const player = state.players.find(({ id }) => id === pending.targetId)!;
  const definition = CARDS[pending.card.type];
  applyDamage(state, player, damage);
  if (player.alive) player.tokens = Math.min(MAX_TOKENS, player.tokens + pending.tokens);
  state.discard.push(pending.card);
  state.pendingCurse = null;
  addLog(state, `${player.name} 님이 ${definition.name}를 받아 피해 ${damage}를 처리했습니다.`);
  endTurn(state, random);
};

export function acceptCurse(state: GameState, random: Random = Math.random) {
  if (state.phase !== "curse" || !state.pendingCurse) throw new Error("받아들일 저주가 없습니다.");
  const target = state.players.find(({ id }) => id === state.pendingCurse!.targetId)!;
  target.seal = false;
  const definition = CARDS[state.pendingCurse.card.type];
  if (definition.kind === "forbidden") {
    state.phase = "forbidden";
    return;
  }
  completeCurse(state, "damage" in definition ? definition.damage : 0, random);
}

export function resolveForbidden(state: GameState, choice: "safe" | "gamble", random: Random = Math.random) {
  if (state.phase !== "forbidden" || !state.pendingCurse) throw new Error("금단 주문을 선택할 차례가 아닙니다.");
  if (choice === "safe") {
    completeCurse(state, 2, random);
    return { damage: 2 };
  }

  const roll = Math.floor(random() * 6) + 1;
  addLog(state, `금단의 주사위가 ${roll}을 가리켰습니다.`);
  if (roll === 6) {
    const source = state.players.find(({ id }) => id === state.pendingCurse!.sourceId)!;
    applyDamage(state, source, 2);
    addLog(state, `주문이 역류해 ${source.name} 님이 피해 2를 받았습니다.`);
    completeCurse(state, 0, random);
    return { roll, reflectedDamage: 2 };
  }
  if (roll === 5) {
    const target = state.players.find(({ id }) => id === state.pendingCurse!.targetId)!;
    const healed = Math.min(1, MAX_HP - target.hp);
    target.hp += healed;
    addLog(state, `${target.name} 님이 체력 ${healed}을 회복했습니다.`);
    completeCurse(state, 0, random);
    return { roll, healed };
  }

  const damage = roll === 1 ? 3 : roll <= 3 ? 2 : 1;
  completeCurse(state, damage, random);
  return { roll, damage };
}
