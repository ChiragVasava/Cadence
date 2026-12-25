import React, { useRef, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

export default function Virtual({ items, height, render, reset }) {
  const ref = useRef(null);
  const rows = useVirtualizer({
    count: items.length,
    getScrollElement: () => ref.current,
    estimateSize: () => height,
    overscan: 6,
  });
  useEffect(() => {
    ref.current.scrollTop = 0;
  }, [reset]);
  return (
    <div className="min-h-0 flex-1 overflow-auto" ref={ref}>
      <div className="relative" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map(({ index, start }) => (
          <div
            key={items[index].id}
            className="absolute top-0 w-full"
            style={{ height, transform: "translateY(" + start + "px)" }}
          >
            {render(items[index], index)}
          </div>
        ))}
      </div>
    </div>
  );
}
