import { supabase } from "@/lib/supabase";

export async function hasUnreadChatNotifications(): Promise<boolean> {
  const { data, error } = await supabase
    .from("chat_message_notifications")
    .select("id")
    .is("read_at", null)
    .limit(1);

  if (error) throw error;
  return Boolean(data?.length);
}
