/** 앱이 sendMessage 로 보내는 값 */
export interface IncomingChat {
  content: string;
  tags: string[];
  sender: string;
  senderId: number;
  replyToId: number | null;
}

export interface SavedChat {
  id: number;
  sent_at: string;
}

/** 서버가 receiveMessage 로 방 전체에 보내는 값 */
export interface OutgoingChat extends IncomingChat {
  id: number;
  sent_at: string;
}

/** 저장하지 않은 글을 messageRejected 로 보낸 사람에게만 돌려주는 값 */
export interface RejectedChat {
  reason: "profanity";
  content: string;
  replyToId: number | null;
}
