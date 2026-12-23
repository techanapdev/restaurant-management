import { route } from "@/lib/api/route";
import { ChatParams } from "@/modules/line-reports/schema";
import { removeChat } from "@/modules/line-reports/server/chat-service";

/** DELETE /api/v1/line-chats/:chatId — stop reports and answers in a chat (owner). */
export const DELETE = route({ params: ChatParams }, ({ supabase, params }) => removeChat(supabase, params.chatId));
