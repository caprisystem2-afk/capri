"use client";

import { useEffect, useRef, useState } from "react";

type Message = { role: "user" | "bot"; text: string };

const GREETING =
  "Hello! Main aapke recorded figures se jawab deta hoon — stock, sales, pending payments, expenses aur profit ke baare mein pooch sakte hain. Main kuch bhi change nahi kar sakta, sirf bata sakta hoon.";

const SUGGESTIONS = [
  "Hello",
  "Total stock value kitni hai?",
  "Which products are low on stock?",
  "Total pending kitna hai?",
  "Aaj ki sale kitni hai?",
  "Total expenses kitne hain?",
  "Aaj ka profit kitna hai?",
  "Is month ka profit/loss kya hai?",
];

const ERROR_MESSAGE = "Sorry, abhi jawab nahi mil saka. Please dobara koshish karein.";

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([{ role: "bot", text: GREETING }]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages, sending]);

  async function sendQuestion(question: string) {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    setInput("");
    setSending(true);
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = (await res.json().catch(() => null)) as { answer?: string; error?: string } | null;
      const answer = res.ok && data?.answer ? data.answer : ERROR_MESSAGE;
      setMessages((prev) => [...prev, { role: "bot", text: answer }]);
    } catch {
      setMessages((prev) => [...prev, { role: "bot", text: ERROR_MESSAGE }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-xl font-bold text-black">Chatbot</h1>

      <div
        ref={listRef}
        className="flex max-h-[60vh] min-h-64 flex-col gap-3 overflow-y-auto rounded border border-[#cfe3d8] bg-white p-4"
      >
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <p
              className={`max-w-[85%] rounded px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                msg.role === "user"
                  ? "bg-[#023f30] text-white"
                  : "border border-[#cfe3d8] bg-[#f0f7f3] text-black"
              }`}
            >
              {msg.text}
            </p>
          </div>
        ))}
        {sending && (
          <div className="flex justify-start">
            <p className="rounded border border-[#cfe3d8] bg-[#f0f7f3] px-3 py-2 text-sm text-gray-600">
              Jawab likh raha hoon…
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => sendQuestion(suggestion)}
            disabled={sending}
            className="rounded-full border border-[#cfe3d8] bg-white px-3 py-1.5 text-sm text-[#023f30] hover:bg-[#f0f7f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30] disabled:opacity-60"
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <label htmlFor="chat-question" className="sr-only">
          Apna sawal likhein
        </label>
        <input
          id="chat-question"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Apna sawal likhein…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#023f30]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="shrink-0 rounded bg-[#023f30] px-4 py-2 text-sm font-semibold text-white hover:bg-[#023629] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30] disabled:opacity-60"
        >
          {sending ? "Bhej raha hoon…" : "Send"}
        </button>
      </form>
    </div>
  );
}
