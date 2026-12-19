"use client";

import { useEffect, useState } from "react";
import {
  Accessibility,
  Contrast,
  Type,
  MousePointer2,
  Link2,
  Eye,
  RotateCcw,
} from "lucide-react";
import { Modal } from "./common";

const settings = [
  ["large", "Larger text", "Increase the size of interface text.", Type],
  [
    "contrast",
    "High contrast",
    "Strengthen text, controls and separators.",
    Contrast,
  ],
  [
    "motion",
    "Reduce motion",
    "Stop animation and avoid smooth scrolling.",
    Eye,
  ],
  [
    "focus",
    "Emphasize focus",
    "Use a wider outline for keyboard navigation.",
    MousePointer2,
  ],
  [
    "links",
    "Underline links",
    "Make links easier to distinguish from text.",
    Link2,
  ],
] as const;
const key = "taskflow.accessibility.v1";
export function loadPreferences() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return settings
      .map((s) => s[0])
      .filter((k) => Array.isArray(value) && value.includes(k));
  } catch {
    return [];
  }
}
export function AccessibilityMenu() {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(loadPreferences);
  useEffect(() => {
    document.documentElement.dataset.access = enabled.join(" ");
    try {
      localStorage.setItem(key, JSON.stringify(enabled));
    } catch {
      /* In-memory preferences still apply. */
    }
  }, [enabled]);
  return (
    <>
      <button
        className="tf-access"
        type="button"
        title="Accessibility"
        aria-label="Accessibility"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Accessibility size={20} />
      </button>
      {open && (
        <Modal
          title="Accessibility"
          description="Display preferences apply on this device."
          close={() => setOpen(false)}
        >
          <div className="tf-options">
            {settings.map(([id, title, description, Icon]) => (
              <label key={id} className="tf-check">
                <Icon size={19} />
                <span>
                  {title}
                  <small>{description}</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={title}
                  checked={enabled.includes(id)}
                  onChange={(e) =>
                    setEnabled(
                      e.target.checked
                        ? [...enabled, id]
                        : enabled.filter((k) => k !== id),
                    )
                  }
                />
              </label>
            ))}
          </div>
          <div className="tf-actions">
            <button onClick={() => setEnabled([])}>
              <RotateCcw />
              Reset display
            </button>
            <button className="primary" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
