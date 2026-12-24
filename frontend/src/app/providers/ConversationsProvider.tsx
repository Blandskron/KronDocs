import type { PropsWithChildren } from "react";
import { createContext, useContext, useState } from "react";

import { useConversations } from "@/features/conversations/hooks/useConversations.ts";
import { useAuthContext } from "./AuthProvider.tsx";

type ConversationsContextValue = ReturnType<typeof useConversations> & {
  /** Aumenta con cada «Nuevo chat», para que el chat vacíe su borrador. */
  newChatCount: number;
  startNewChat: () => void;
};

const ConversationsContext = createContext<ConversationsContextValue | null>(
  null,
);

/** Una sola lista de conversaciones para el historial lateral y las páginas. */
export function ConversationsProvider({ children }: PropsWithChildren) {
  const { conversationClient, storageScope } = useAuthContext();
  const conversations = useConversations(storageScope, conversationClient);
  const [newChatCount, setNewChatCount] = useState(0);
  const { createNewConversation } = conversations;

  function startNewChat() {
    setNewChatCount((count) => count + 1);
    void createNewConversation();
  }

  return (
    <ConversationsContext.Provider
      value={{ ...conversations, newChatCount, startNewChat }}
    >
      {children}
    </ConversationsContext.Provider>
  );
}

export function useConversationsContext() {
  const context = useContext(ConversationsContext);
  if (!context)
    throw new Error(
      "useConversationsContext must be used inside ConversationsProvider",
    );
  return context;
}
