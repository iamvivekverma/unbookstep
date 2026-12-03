"use client";

import { KIND_LABEL, type Artifact } from "./types";
import { downloadSceneDeck } from "@/lib/download-deck";

export default function ArtifactCard({ artifact, onOpen }: { artifact: Artifact; onOpen: (draftId: string) => void }) {
  const isDeck = artifact.kind === "scene-deck";
  return (
    <div className="ax-artifact">
      <div className="ax-artifact-main">
        <div className="ax-artifact-text">
          <span className="ax-caption">{KIND_LABEL[artifact.kind] ?? "Draft"}</span>
          <strong>{artifact.title}</strong>
          {artifact.meta ? <span className="ax-sub">{artifact.meta}</span> : <span className="ax-sub">Saved to your Library as a draft</span>}
        </div>
        <div className="ax-artifact-actions">
          <button type="button" className="ax-btn ax-btn-primary" onClick={() => onOpen(artifact.draftId)}>
            Open
          </button>
          {isDeck && (
            <button
              type="button"
              className="ax-btn"
              onClick={() => downloadSceneDeck(artifact.draftId, `${artifact.title || "scene-deck"}.html`)}
            >
              Download
            </button>
          )}
        </div>
      </div>
      {artifact.notes && artifact.notes.length > 0 && (
        <div className="ax-artifact-notes">
          <span className="ax-caption">Worth a look before you record</span>
          <ul>
            {artifact.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
