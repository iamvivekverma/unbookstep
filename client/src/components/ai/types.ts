export type ArtifactKind = "scene-deck" | "course" | "video-plan" | "notes";

export interface Artifact {
  draftId: string;
  kind: ArtifactKind;
  title: string;
  meta?: string;
  notes?: string[];
}

export interface Conversation {
  id: string;
  title: string;
  contextCourseId: string | null;
  contextVideoId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  artifacts?: Artifact[];
  createdAt?: string;
}

export interface Draft {
  id: string;
  type: string;
  title: string;
  status: "draft" | "approved" | "published";
  parsedContent?: any;
  createdAt: string;
  updatedAt: string;
}

export interface CourseOption {
  id: string;
  slug: string;
  title: string;
  language: string | null;
  videos: Array<{ id: string; order: number; title: string; hasNotes: boolean }>;
}

/** What the server streams back while it works. */
export type StreamEvent =
  | { t: "meta"; conversationId: string }
  | { t: "status"; label: string; value?: number }
  | { t: "artifact"; draftId: string; kind: ArtifactKind; title: string; meta?: string; notes?: string[] }
  | { t: "text"; delta: string }
  | { t: "error"; message: string }
  | { t: "done" };

/** A request ready to send: the words shown in the chat, plus any structured payload. */
export interface Outgoing {
  message: string;
  intent?: { type: "scene-deck"; brief: Record<string, unknown> };
  context?: { courseId?: string; videoId?: string };
}

export const KIND_LABEL: Record<string, string> = {
  "scene-deck": "Scene deck",
  course: "Course",
  "video-plan": "Lecture plan",
  notes: "Study notes",
};
