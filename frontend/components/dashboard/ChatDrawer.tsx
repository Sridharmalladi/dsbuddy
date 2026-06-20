"use client";

import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { sendChatMessage, ApiError } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import type { AnalyzeResponse } from "@/lib/types";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  MessageCircleIcon,
  SendIcon,
  BotIcon,
  UserIcon,
  AlertCircleIcon,
} from "lucide-react";
import { useIsMobile } from "@/lib/hooks";

// ── Loading dots ───────────────────────────────────────────────────────────────

function LoadingDots() {
  return (
    <div className="flex items-center gap-1 px-3 py-2">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </div>
  );
}

// ── Message bubble ─────────────────────────────────────────────────────────────

interface MessageBubbleProps {
  role: "user" | "assistant";
  content: string;
}

function MessageBubble({ role, content }: MessageBubbleProps) {
  const isUser = role === "user";
  return (
    <div className={cn("flex gap-2", isUser ? "flex-row-reverse" : "flex-row")}>
      <div
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border mt-0.5",
          isUser
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-muted text-muted-foreground border-border"
        )}
      >
        {isUser ? (
          <UserIcon className="h-3 w-3" />
        ) : (
          <BotIcon className="h-3 w-3" />
        )}
      </div>
      <div
        className={cn(
          "max-w-[80%] rounded-lg px-3 py-2 text-xs leading-relaxed",
          isUser
            ? "bg-primary text-primary-foreground rounded-tr-none"
            : "bg-muted text-foreground rounded-tl-none"
        )}
      >
        {content}
      </div>
    </div>
  );
}

// ── Chat input ─────────────────────────────────────────────────────────────────

interface ChatInputProps {
  onSend: (question: string) => void;
  disabled: boolean;
  isPending: boolean;
  remaining: number;
}

function ChatInput({ onSend, disabled, isPending, remaining }: ChatInputProps) {
  const [value, setValue] = useState("");

  function handleSend() {
    const q = value.trim();
    if (!q || disabled || isPending) return;
    onSend(q);
    setValue("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled || isPending}
          placeholder={
            disabled
              ? "No messages remaining"
              : "Ask about your dataset… (Enter to send)"
          }
          rows={2}
          className={cn(
            "flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          )}
        />
        <Button
          size="icon"
          onClick={handleSend}
          disabled={!value.trim() || disabled || isPending}
          className="h-9 w-9 shrink-0"
          aria-label="Send"
        >
          <SendIcon className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-[10px] text-muted-foreground">
          Shift+Enter for new line
        </p>
        <Badge
          variant="outline"
          className={cn(
            "text-[10px]",
            remaining === 0 && "border-destructive/50 text-destructive",
            remaining === 1 && "border-yellow-400 text-yellow-700 dark:text-yellow-400",
          )}
        >
          {remaining} message{remaining !== 1 ? "s" : ""} remaining
        </Badge>
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

interface ChatDrawerProps {
  result: AnalyzeResponse;
}

export function ChatDrawer({ result }: ChatDrawerProps) {
  const isMobile = useIsMobile();
  const {
    messages,
    messagesRemaining,
    isChatOpen,
    addMessage,
    setMessagesRemaining,
    setChatOpen,
    sessionId,
  } = useAppStore();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isChatOpen]);

  const contextSummary =
    result.insights?.summary ??
    `Dataset: ${result.file_info.filename}, ${result.file_info.row_count} rows, ${result.file_info.column_count} columns.`;

  const mutation = useMutation({
    mutationFn: (question: string) =>
      sendChatMessage({
        session_id: sessionId ?? "default",
        question,
        context_summary: contextSummary,
      }),

    onMutate: (question) => {
      setErrorMsg(null);
      addMessage({ role: "user", content: question });
    },

    onSuccess: (data) => {
      addMessage({ role: "assistant", content: data.answer });
      setMessagesRemaining(data.messages_remaining);
    },

    onError: (err) => {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Try again.";
      setErrorMsg(msg);
    },
  });

  const exhausted = messagesRemaining <= 0;

  return (
    <>
      {/* Floating trigger button */}
      <Button
        onClick={() => setChatOpen(true)}
        className="fixed bottom-6 right-6 z-40 shadow-lg gap-2 rounded-full px-4"
        disabled={exhausted && messages.length === 0}
      >
        <MessageCircleIcon className="h-4 w-4" />
        <span className="text-xs">
          Ask AI{" "}
          <span className="opacity-80">
            ({messagesRemaining} remaining)
          </span>
        </span>
      </Button>

      {/* Sheet drawer */}
      <Sheet open={isChatOpen} onOpenChange={setChatOpen}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className={
            isMobile
              ? "flex flex-col p-0 gap-0 h-[80vh] rounded-t-xl"
              : "w-full sm:max-w-md flex flex-col p-0 gap-0"
          }
        >
          {/* Header */}
          <SheetHeader className="px-4 py-3 border-b shrink-0">
            <div className="flex items-center justify-between">
              <SheetTitle className="text-sm flex items-center gap-2">
                <BotIcon className="h-4 w-4 text-primary" />
                AI Assistant
              </SheetTitle>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  exhausted && "border-destructive/50 text-destructive",
                )}
              >
                {messagesRemaining} / 3 remaining
              </Badge>
            </div>
            <p className="text-[10px] text-muted-foreground text-left">
              Ask up to 3 questions about this dataset.
            </p>
          </SheetHeader>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
                <BotIcon className="h-8 w-8 text-muted-foreground/40" />
                <p className="text-xs text-muted-foreground max-w-[200px]">
                  Ask anything about your dataset — quality issues, which model
                  to use, how to handle missing values…
                </p>
              </div>
            ) : (
              messages.map((msg, i) => (
                <MessageBubble key={i} role={msg.role} content={msg.content} />
              ))
            )}

            {mutation.isPending && (
              <div className="flex gap-2">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border bg-muted mt-0.5">
                  <BotIcon className="h-3 w-3 text-muted-foreground" />
                </div>
                <div className="bg-muted rounded-lg rounded-tl-none">
                  <LoadingDots />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                <AlertCircleIcon className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                {errorMsg}
              </div>
            )}

            {exhausted && messages.length > 0 && (
              <p className="text-center text-[10px] text-muted-foreground pt-2">
                Message limit reached. Start a new analysis to ask more
                questions.
              </p>
            )}

            <div ref={bottomRef} />
          </div>

          <Separator />

          {/* Input area */}
          <div className="px-4 py-3 shrink-0">
            <ChatInput
              onSend={(q) => mutation.mutate(q)}
              disabled={exhausted}
              isPending={mutation.isPending}
              remaining={messagesRemaining}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
