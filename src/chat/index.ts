import {
  emptySession,
  message,
  transfer,
  type Session,
  type Message,
} from "../model";
export class ChatState {
  session: Session = emptySession();
  drafts = { A: message(), B: message() };
  send(chat: "A" | "B") {
    const m = this.drafts[chat];
    if (
      !m.blocks.some((b) =>
        b.runs.some((r) =>
          r.kind === "math" ? r.source.trim() : r.text.trim(),
        ),
      )
    )
      throw Error("Add text or an equation before sending.");
    this.session.chats[chat].push(m);
    this.drafts[chat] = message();
    return m;
  }
  transfer(m: Message, to: "A" | "B") {
    const c = transfer(m);
    this.session.chats[to].push(c);
    return c;
  }
}
