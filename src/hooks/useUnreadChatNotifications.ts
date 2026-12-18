import { useEffect, useState } from "react";
import { useAuth, useUserSettings } from "@/context";
import { hasUnreadChatNotifications } from "@/lib/chatNotifications";
import { supabase } from "@/lib/supabase";
import { DEFAULT_NOTIFICATION_SETTINGS } from "@/lib/userSettings";

export function useUnreadChatNotifications(): boolean {
  const { user } = useAuth();
  const { settings } = useUserSettings();
  const recipient = user?.id;
  const enabled = (settings?.notifications ?? DEFAULT_NOTIFICATION_SETTINGS).chat_notifications;
  const [unreadRecipient, setUnreadRecipient] = useState<string>();

  useEffect(() => {
    setUnreadRecipient(undefined);
    if (!recipient || !enabled) return;
    let active = true;
    let request = 0;

    function refresh() {
      const currentRequest = ++request;
      void hasUnreadChatNotifications().then((unread) => {
        if (active && currentRequest === request) setUnreadRecipient(unread ? recipient : undefined);
      }).catch(() => undefined);
    }

    refresh();
    const channel = supabase
      .channel(`chat-notifications:${recipient}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "chat_message_notifications",
        filter: `recipient_id=eq.${recipient}`,
      }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [recipient, enabled]);

  return Boolean(enabled && recipient && unreadRecipient === recipient);
}
