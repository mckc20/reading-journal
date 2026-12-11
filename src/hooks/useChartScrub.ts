import { useRef, type MouseEvent, type PointerEvent } from "react";

interface ScrubPoint {
  key: string;
  x: number;
}

export function useChartScrub(points: readonly ScrubPoint[], select: (key: string | null) => void, enabled = true) {
  const pointer = useRef<{ id: number; x: number; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);

  function selectAt(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (!width || points.length === 0) return;
    const x = (event.clientX - left) / width * 100;
    const nearest = points.reduce((closest, point) =>
      Math.abs(point.x - x) < Math.abs(closest.x - x) ? point : closest
    );
    select(nearest.key);
  }

  if (!enabled) return {};

  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick.current = false;
      pointer.current = { id: event.pointerId, x: event.clientX, dragged: false };
      if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
      selectAt(event);
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary) return;
      const active = pointer.current;
      if (active?.id === event.pointerId && Math.abs(event.clientX - active.x) > 5) active.dragged = true;
      if (event.pointerType === "mouse" || active?.id === event.pointerId) selectAt(event);
    },
    onPointerLeave() {
      if (!pointer.current) select(null);
    },
    onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
      if (pointer.current?.id !== event.pointerId) return;
      suppressClick.current = pointer.current.dragged;
      pointer.current = null;
      select(null);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (event.detail === 0 || !suppressClick.current) return;
      suppressClick.current = false;
      event.stopPropagation();
    },
  };
}
