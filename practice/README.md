# 실습: 까다로운 채팅 문제 풀기

`chatProblems.test.ts`는 아직 풀지 않은 문제를 보여줍니다. **지금은 세 테스트가 모두 실패하는 것이 정상입니다.** 해결 코드를 쓴 뒤 통과하는지 확인하세요.

```bash
docker run -d --name citychat-bench -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
npm run practice
```

다른 로컬 PostgreSQL은 `BENCH_DATABASE_URL`로 지정합니다. 시험마다 새 데이터베이스를 만들고 지우며, 로컬이 아닌 DB에는 접속하지 않습니다.

## 약속한 형식

| 문제 | 서버가 지킬 약속 |
| --- | --- |
| 순서 | `receiveMessage`에 방마다 1부터 빈틈없이 이어지는 `seq`를 담는다 |
| 중복 | 같은 사용자가 같은 `clientMessageId`로 여러 번 보내도 한 번만 저장한다 |
| 재연결 | `sync` 이벤트로 `{ afterSeq }`를 받으면, 그보다 뒤의 메시지 배열을 `seq` 순으로 응답한다 |

운영자가 가린 글(`deleted_flag`)도 `seq`는 그대로 차지합니다. `sync`로 보낼 때 번호는 빼지 않고 `content`만 비웁니다. 번호를 빼면 받는 쪽이 글을 놓친 것으로 오해합니다.

## 보낸 사람 확인을 만들 때

지금 채팅 서버는 누가 보냈는지, 그 방에 쓸 수 있는 사람인지 확인하지 않습니다. 동네 밖에서 쓰지 못하게 막는 일은 앱 화면만 하고 있습니다. 서버에서도 확인할 때는 앱의 `app/api/areas/pass`와 같은 규칙을 지킵니다.

| 방 | 쓸 수 있는 사람 |
| --- | --- |
| 체험 방 (104) | 로그인한 사람 |
| 구역 (101~103) | 그 방의 입장권이 있는 사람, 또는 운영자(`users.user_role = 'admin'`) |

운영자인지는 화면이 보낸 값이 아니라 DB의 값으로 판단합니다.

## 고칠 곳

- `bench/localDb.ts`의 `SCHEMA`와 `LocalChatStore`: 로컬에서 먼저 열, 제약, 저장 함수를 시험합니다.
- `src/parseChat.ts`, `src/chatServer.ts`: `clientMessageId`를 받고 `seq`와 `sync`를 처리합니다.
- `src/chatStore.ts`: 로컬에서 통과한 저장 함수를 Supabase에서 호출합니다. 운영 DB를 바꾸기 전에 별도 프로젝트에서 먼저 확인하세요.

## 막히면 생각해 볼 질문

1. 번호를 읽는 일과 메시지를 저장하는 일 사이에 다른 메시지가 끼어들면 어떻게 되나요?
2. 같은 메시지의 재전송이 정확히 동시에 도착해도 한 번만 저장되나요?
3. 태그 저장이 끝날 때까지 다른 메시지도 기다려야 하나요?
