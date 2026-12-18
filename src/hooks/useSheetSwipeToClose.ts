import { useEffect, type RefObject } from "react";

export const DETAIL_SHEET_MEDIA = "(max-width: 767px)";

export function useSheetSwipeToClose({
  sheetRef, scrollerRef, close, enabled = true, isClosing,
}: {
  sheetRef: RefObject<HTMLElement>;
  scrollerRef?: RefObject<HTMLElement>;
  close: () => void;
  enabled?: boolean;
  isClosing?: () => boolean;
}) {
  useEffect(() => {
    const sheet = sheetRef.current;
    const scroller = scrollerRef?.current ?? sheet;
    if (!enabled || !sheet || !scroller) return;
    const phone = window.matchMedia(DETAIL_SHEET_MEDIA);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function hasScrolled(target: EventTarget | null) {
      // The account panel contains separate scroll areas for settings and chats.
      for (let node = target instanceof Element ? target : null; node && node !== scroller; node = node.parentElement) {
        if (node.scrollTop > 0) return true;
      }
      return (scroller?.scrollTop ?? 0) > 0;
    }

    let start: { x: number; y: number; id: number; dragging: boolean } | null = null;
    let settle: Animation | null = null;

    function resetDrag() {
      start = null;
      settle?.cancel();
      settle = null;
      if (!sheet?.style.getPropertyValue("--sheet-drag-transform")) return;
      const transform = getComputedStyle(sheet).transform;
      sheet.style.removeProperty("--sheet-drag-transform");
      if (!reducedMotion.matches) {
        settle = sheet.animate([{ transform }, { transform: "none" }], {
          duration: 220,
          easing: "cubic-bezier(.2, .75, .25, 1)",
        });
      }
    }

    function onTouchStart(event: TouchEvent) {
      if (isClosing?.()) return;
      if (event.touches.length !== 1) {
        resetDrag();
        return;
      }
      if (!phone.matches || settle?.playState === "running" || hasScrolled(event.target) ||
        sheet?.getAnimations().some((animation) => animation.playState === "running") ||
        !(event.target instanceof Element) ||
        event.target.closest("button, a, input, select, textarea, summary")) return;

      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, id: touch.identifier, dragging: false };
    }

    function onTouchMove(event: TouchEvent) {
      if (!start || !sheet) return;
      const touch = Array.from(event.touches).find(({ identifier }) => identifier === start?.id);
      if (!touch) return;
      const dx = Math.abs(touch.clientX - start.x);
      const dy = touch.clientY - start.y;

      if (!start.dragging && Math.max(dx, Math.abs(dy)) < 5) return;
      if (!start.dragging && (dy <= dx * 1.25 || hasScrolled(event.target) || !event.cancelable)) {
        start = null;
        return;
      }

      start.dragging = true;
      if (event.cancelable) event.preventDefault();
      if (!reducedMotion.matches) {
        // Snap to physical pixels so the rounded edge stays crisp while held.
        const distance = Math.min(sheet.clientHeight, Math.max(0, dy));
        const offset = Math.round(distance * window.devicePixelRatio) / window.devicePixelRatio;
        sheet.style.setProperty("--sheet-drag-transform", `translateY(${offset}px)`);
      }
    }

    function onTouchEnd(event: TouchEvent) {
      if (!start) return;
      const touch = Array.from(event.changedTouches).find(({ identifier }) => identifier === start?.id);
      const shouldClose = start.dragging && touch && touch.clientY - start.y >= 80;
      if (shouldClose) {
        start = null;
        close();
      } else {
        resetDrag();
      }
    }

    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, { passive: false });
    scroller.addEventListener("touchend", onTouchEnd, { passive: true });
    scroller.addEventListener("touchcancel", resetDrag, { passive: true });
    return () => {
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", resetDrag);
      settle?.cancel();
    };
  }, [close, enabled, isClosing, scrollerRef, sheetRef]);
}
