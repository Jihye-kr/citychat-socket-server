import { execFileSync } from "child_process";
import { mkdirSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { parseArgs } from "util";
import type { Socket } from "socket.io-client";
import { sleep, startServer } from "../test/helpers";
import { createLocalDb, LocalChatStore } from "./localDb";

const { values: args } = parseArgs({
  options: {
    users: { type: "string", default: "20" },
    cuts: { type: "string", default: "2" },
    runs: { type: "string", default: "5" },
    label: { type: "string", default: "baseline" },
  },
});

const config = {
  users: Number(args.users),
  cutsPerUser: Number(args.cuts),
  runs: Number(args.runs),
  seconds: 6,
  messagesPerSecond: 50,
  taggedRatio: 0.3,
  dbRoundTripMs: 20,
  reconnectDelayMs: 500,
};
const ROOM = 1;
const TAGS = ["맛집", "카페", "강남"];

/** 같은 seed 면 항상 같은 순서의 수를 만든다(mulberry32). */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const round = (value: number) => Math.round(value * 100) / 100;

/** 지금 앱의 화면: 도착한 순서대로 목록 끝에 붙인다. */
class Screen {
  readonly ids: number[] = [];
  readonly latencies: number[] = [];

  constructor(readonly socket: Socket) {
    socket.on("receiveMessage", (m: { id: number; content: string }) => {
      this.ids.push(m.id);
      this.latencies.push(performance.now() - Number(m.content.split("|")[1]));
    });
  }
}

async function runOnce(seed: number) {
  const random = createRandom(seed);
  const db = await createLocalDb();
  const server = await startServer(new LocalChatStore(db.pool, config.dbRoundTripMs));
  try {
    const sockets = await Promise.all(
      Array.from({ length: config.users }, () => server.join(String(ROOM)))
    );
    const screens = sockets.map((socket) => new Screen(socket));

    const durationMs = config.seconds * 1000;
    for (const socket of sockets) {
      for (let i = 0; i < config.cutsPerUser; i++) {
        const at = 500 + random() * (durationMs - 1500);
        setTimeout(() => socket.io.engine.close(), at);
      }
    }

    const total = config.seconds * config.messagesPerSecond;
    const startedAt = performance.now();
    for (let i = 0; i < total; i++) {
      const wait = startedAt + (i * 1000) / config.messagesPerSecond - performance.now();
      if (wait > 0) await sleep(wait);
      const user = Math.floor(random() * config.users);
      sockets[user].emit("sendMessage", {
        content: `${i}|${performance.now()}`,
        tags: random() < config.taggedRatio ? TAGS : [],
        sender: `user${user + 1}`,
        senderId: user + 1,
        replyToId: null,
      });
    }
    await sleep(2500);

    // 새로고침했을 때의 순서. 앱의 기록 조회와 같이 sent_at 으로 정렬한다.
    const { rows } = await db.pool.query(
      "select id::int from chats where chat_room_id = $1 order by sent_at, id",
      [ROOM]
    );
    const position = new Map<number, number>(rows.map((row, i) => [row.id, i]));

    let missing = 0;
    let duplicates = 0;
    let neighbours = 0;
    let inverted = 0;
    let identical = 0;
    for (const { ids } of screens) {
      const unique = new Set(ids).size;
      missing += rows.length - unique;
      duplicates += ids.length - unique;
      for (let i = 1; i < ids.length; i++) {
        neighbours++;
        if (position.get(ids[i])! < position.get(ids[i - 1])!) inverted++;
      }
      if (ids.length === rows.length && ids.every((id, i) => position.get(id) === i)) {
        identical++;
      }
    }
    const latencies = screens.flatMap((s) => s.latencies).sort((a, b) => a - b);

    return {
      seed,
      sent: total,
      saved: rows.length,
      missingPct: round((100 * missing) / (rows.length * config.users)),
      invertedPct: round((100 * inverted) / neighbours),
      duplicates,
      identicalScreens: identical,
      latencyP50Ms: round(percentile(latencies, 0.5)),
      latencyP95Ms: round(percentile(latencies, 0.95)),
    };
  } finally {
    await server.close();
    await db.drop();
  }
}

type Result = Awaited<ReturnType<typeof runOnce>>;

function summarize(results: Result[], key: keyof Result) {
  const sorted = results.map((r) => r[key]).sort((a, b) => a - b);
  return { median: percentile(sorted, 0.5), min: sorted[0], max: sorted[sorted.length - 1] };
}

async function main() {
  const results: Result[] = [];
  for (let seed = 1; seed <= config.runs; seed++) {
    const result = await runOnce(seed);
    console.log(JSON.stringify(result));
    results.push(result);
  }

  const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8" }).trim();
  const report = {
    label: args.label,
    commit: git("rev-parse", "HEAD"),
    uncommittedChanges: git("status", "--porcelain", "--", ".", ":!bench/results") !== "",
    environment: {
      node: process.version,
      cpu: `${os.cpus()[0].model} x ${os.cpus().length}`,
      note: "서버, 가상 사용자, PostgreSQL 을 한 컴퓨터에서 실행",
    },
    config,
    summary: {
      missingPct: summarize(results, "missingPct"),
      invertedPct: summarize(results, "invertedPct"),
      identicalScreens: summarize(results, "identicalScreens"),
      latencyP50Ms: summarize(results, "latencyP50Ms"),
      latencyP95Ms: summarize(results, "latencyP95Ms"),
    },
    results,
  };
  const dir = path.join(__dirname, "results");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${args.label}-users${config.users}-cuts${config.cutsPerUser}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  console.log(report.summary, file);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
