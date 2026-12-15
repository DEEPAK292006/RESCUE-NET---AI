import React from "react";
import type { IncidentTimelineEntry } from "@rescuenet/shared-types";

export function Timeline({ entries }: { entries: IncidentTimelineEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-[#6E6E73]">No timeline events recorded yet.</p>;
  }

  return (
    <ol className="relative space-y-4 border-l border-[#D2D2D7] pl-5">
      {entries.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#FFFFFF] bg-[#0071E3]"
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-[#1D1D1F]">{entry.title}</p>
            <time className="text-xs text-[#6E6E73]">
              {new Date(entry.created_at).toLocaleString()}
            </time>
          </div>
          {entry.detail && <p className="mt-0.5 text-sm text-[#6E6E73]">{entry.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
