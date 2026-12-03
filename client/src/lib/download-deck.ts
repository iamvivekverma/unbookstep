import apiClient from "@/api/client";

export async function downloadSceneDeck(draftId: string, filename?: string): Promise<boolean> {
  try {
    const res = await apiClient.fetchRaw(`/admin/ai/scene-deck/${encodeURIComponent(draftId)}`);
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || `scene-deck-${draftId}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}
