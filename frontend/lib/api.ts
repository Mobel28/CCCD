export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";
export const MEDIA_URL = API_URL.replace(/\/api\/?$/, "");

export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith("/") ? `${MEDIA_URL}${path}` : path;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("textileflow_token") : null;
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail || `Request failed (${response.status})`);
  }
  return response.json();
}

export type User = { id: number; name: string; email: string; role: "marketing" | "designer" | "super_admin"; is_active: boolean };
export type WorkRequest = {
  id: number; title: string; customer_name: string; product_type: string; fabric: string;
  gsm: number | null; colors: string; pattern_style: string; quantity: number; deadline: string;
  description: string; status: string; assigned_designer_id: number | null;
  assigned_designer_name: string | null; creator_name: string; created_by: number;
  priority: "high" | "normal"; days_until_deadline: number;
  revision_count: number; created_at: string; updated_at: string;
};
export type DesignerTask = Omit<WorkRequest, "customer_name" | "quantity" | "creator_name" | "created_by">;
export type Match = {
  id: number; title: string; product_type: string; fabric: string; gsm: number | null;
  colors: string; pattern_style: string; description: string; image_url: string;
  score: number; reason: string;
};
export type Design = {
  id: number; title: string; product_type: string; fabric: string; gsm: number | null;
  colors: string; pattern_style: string; description: string; image_url: string;
  status?: string; revision_number?: number; created_at?: string;
};
export type SupportTicket = {
  id: number; user_id: number; user_name: string; user_email: string; user_role: string;
  message: string; status: "open" | "resolved"; created_at: string;
};
export type TimelineItem = {
  id: number; actor_role: string; actor_name: string; action: string;
  details: string; created_at: string;
};
export type RequestDetail = WorkRequest & {
  matches?: Match[]; timeline: TimelineItem[]; checklist?: string[]; ambiguities?: string[];
  submissions: { id: number; designer_name: string; message: string; file_url: string | null; image_url: string | null; ai_validation_status: string; ai_missing_items: string; revision_number: number; created_at: string }[];
  review_comments: { action: string; comment: string; reviewer_name: string; created_at: string }[];
};
export type DesignerTaskDetail = Omit<RequestDetail, "customer_name" | "quantity" | "creator_name" | "created_by">;
export type TaskMessage = {
  id: number; request_id: number; sender_id: number; sender_name: string;
  sender_role: string; recipient_id: number | null; recipient_name: string | null;
  message: string; created_at: string;
};
export type UserNotification = {
  id: number; request_id: number | null; kind: string; message: string;
  is_read: boolean; created_at: string;
};
