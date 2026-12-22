import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { createLocalDb, LocalChatStore, LocalDb } from "../bench/localDb";
import { sleep, startServer, waitFor } from "../test/helpers";

// 아직 풀지 않은 문제를 보여주는 테스트다. 지금은 모두 실패하는 것이 정상이며,
// 해결 방법과 약속한 이벤트 형식은 practice/README.md 에 있다.

type Received = { id: number; content: string; seq?: number };

let db: LocalDb;
let server: Awaited<ReturnType<typeof startServer>>;
let room = 0;

before(async () => {
  db = await createLocalDb();
});
after(() => db.drop());
beforeEach(async () => {
  room += 1;
  server = await startServer(new LocalChatStore(db.pool));
});
afterEach(() => server.close());

const message = (content: string, senderId: number, tags: string[] = []) => ({
  content,
  tags,
  sender: `user${senderId}`,
  senderId,
  replyToId: null,
  clientMessageId: crypto.randomUUID(),
});

async function join() {
  const socket = await server.join(String(room));
  const received: Received[] = [];
  socket.on("receiveMessage", (m: Received) => received.push(m));
  return { socket, received };
}

test("순서: 동시에 보내도 방마다 1부터 이어지는 seq 가 붙는다", async () => {
  const clients = await Promise.all(Array.from({ length: 5 }, join));
  const total = 50;
  for (let i = 0; i < total; i++) {
    const tags = i % 3 === 0 ? ["맛집", "카페", "강남"] : [];
    clients[i % 5].socket.emit("sendMessage", message(`m${i}`, (i % 5) + 1, tags));
  }
  await waitFor(() => clients.every((c) => c.received.length === total), 10_000);

  const bySeq = (list: Received[]) =>
    [...list].sort((a, b) => a.seq! - b.seq!).map((m) => [m.seq, m.id]);
  const expected = bySeq(clients[0].received);
  assert.deepEqual(
    expected.map(([seq]) => seq),
    Array.from({ length: total }, (_, i) => i + 1)
  );
  for (const client of clients) {
    assert.deepEqual(bySeq(client.received), expected);
  }
});

test("중복: 같은 clientMessageId 로 다시 보내도 한 번만 저장한다", async () => {
  const { socket } = await join();
  const sent = message("재전송", 1);
  for (let i = 0; i < 3; i++) socket.emit("sendMessage", sent);
  await sleep(500);

  const { rows } = await db.pool.query(
    "select count(*)::int as n from chats where chat_room_id = $1",
    [room]
  );
  assert.equal(rows[0].n, 1);
});

test("재연결: 마지막 seq 이후에 놓친 메시지를 다시 받는다", async () => {
  const a = await join();
  const b = await join();
  a.socket.emit("sendMessage", message("끊기기 전", 1));
  await waitFor(() => b.received.length === 1);

  b.socket.disconnect();
  for (const content of ["놓침 1", "놓침 2"]) {
    a.socket.emit("sendMessage", message(content, 1));
  }
  await waitFor(() => a.received.length === 3);
  b.socket.connect();

  const missed: Received[] = await b.socket
    .timeout(1000)
    .emitWithAck("sync", { afterSeq: b.received[0].seq });
  assert.deepEqual(
    missed.map((m) => m.seq),
    [2, 3]
  );
  assert.deepEqual(missed.map((m) => m.content).sort(), ["놓침 1", "놓침 2"]);
});
