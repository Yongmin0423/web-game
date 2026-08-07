import test from "node:test";
import assert from "node:assert/strict";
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
} from "./game";

const fixedRandom = () => 0.42;

test("저주는 거부 비용을 쌓아 다음 생존자에게 넘어간다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "test-curse", type: "strong" }];
  state.deck.push({ id: "spare", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;

  playCard(state, "test-curse", target.id, fixedRandom);
  rejectCurse(state);

  assert.equal(state.phase, "curse");
  assert.equal(state.pendingCurse!.tokens, CARDS.strong.rejectCost);
  assert.equal(target.tokens, 2);
  assert.notEqual(state.pendingCurse!.targetId, target.id);
});

test("같은 저주도 토큰이 남아 있으면 여러 바퀴 거부할 수 있다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "test-curse", type: "small" }];
  state.deck.push({ id: "spare", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;
  state.players.forEach((player) => { player.tokens = 4; });

  playCard(state, "test-curse", target.id, fixedRandom);
  for (let index = 0; index < 6; index += 1) rejectCurse(state);

  assert.equal(state.pendingCurse!.tokens, 12);
  assert.ok(state.players.every((player) => player.tokens === 0));
  assert.throws(() => rejectCurse(state), /토큰이 부족/);
});

test("저주를 받은 생존자는 피해와 쌓인 거부 토큰을 처리한다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "test-curse", type: "small" }];
  state.deck.push({ id: "spare", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;

  playCard(state, "test-curse", target.id, fixedRandom);
  state.pendingCurse!.tokens = 2;
  acceptCurse(state, fixedRandom);

  assert.equal(target.hp, 4);
  assert.equal(target.tokens, 7);
  assert.equal(state.phase, "turn");
});

test("상점 회복은 토큰과 한 차례를 소비해 체력을 2 회복한다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hp = 3;
  const actorId = actor.id;

  buyItem(state, "heal", fixedRandom);

  assert.equal(state.players.find(({ id }) => id === actorId)!.hp, 5);
  assert.equal(state.players.find(({ id }) => id === actorId)!.tokens, 1);
  assert.notEqual(currentPlayer(state).id, actorId);
});

test("종결 주문은 생존자 2명일 때 토큰 5개로 상대에게 피해 1을 준다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  const eliminated = state.players.find((player) => player.id !== actor.id)!;
  eliminated.alive = false;
  eliminated.hp = 0;
  const target = state.players.find((player) => player.alive && player.id !== actor.id)!;

  buyItem(state, "finisher", fixedRandom);

  assert.equal(actor.tokens, 0);
  assert.equal(target.hp, 4);
});

test("금단 주문의 안전 선택은 피해 2를 준다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "forbidden-safe", type: "forbidden" }];
  state.deck.push({ id: "spare-safe", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;

  playCard(state, "forbidden-safe", target.id, fixedRandom);
  acceptCurse(state, fixedRandom);
  resolveForbidden(state, "safe", fixedRandom);

  assert.equal(target.hp, 3);
});

test("금단 주문에서 5가 나오면 수락자가 체력 1을 회복한다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "forbidden-heal", type: "forbidden" }];
  state.deck.push({ id: "spare-heal", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;
  target.hp = 3;

  playCard(state, "forbidden-heal", target.id, fixedRandom);
  acceptCurse(state, fixedRandom);
  resolveForbidden(state, "gamble", () => 0.7);

  assert.equal(target.hp, 4);
});

test("금단 주문에서 6이 나오면 시전자가 피해 2를 받는다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "forbidden-reflect", type: "forbidden" }];
  state.deck.push({ id: "spare-reflect", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;

  playCard(state, "forbidden-reflect", target.id, fixedRandom);
  acceptCurse(state, fixedRandom);
  resolveForbidden(state, "gamble", () => 0.9);

  assert.equal(actor.hp, 3);
  assert.equal(target.hp, 5);
});

test("토큰 강탈은 상대에게서 최대 2개를 가져온다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  actor.hand = [{ id: "steal-two", type: "steal" }];
  state.deck.push({ id: "spare-steal", type: "small" });
  draw(state);
  const target = state.players.find((player) => player.id !== actor.id)!;

  playCard(state, "steal-two", target.id, fixedRandom);

  assert.equal(actor.tokens, 7);
  assert.equal(target.tokens, 3);
});

test("거부 봉인은 다음 저주의 거부 비용을 한 번만 2 높인다", () => {
  const state = createGame(["A", "B", "C"], fixedRandom);
  const actor = currentPlayer(state);
  const target = state.players[(state.currentIndex + 2) % state.players.length]!;
  actor.hand = [{ id: "seal-once", type: "swap" }];
  state.deck.push({ id: "spare-seal", type: "small" });
  draw(state);
  playCard(state, "seal-once", target.id, fixedRandom);

  const nextActor = currentPlayer(state);
  nextActor.hand = [{ id: "sealed-curse", type: "small" }];
  state.deck.push({ id: "spare-curse", type: "small" });
  draw(state);
  playCard(state, "sealed-curse", target.id, fixedRandom);
  rejectCurse(state);

  assert.equal(target.tokens, 1);
  assert.equal(state.pendingCurse!.tokens, 4);
  assert.equal(target.seal, false);
});
