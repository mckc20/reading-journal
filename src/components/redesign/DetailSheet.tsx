import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import BackButton from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { DETAIL_SHEET_MEDIA, useSheetSwipeToClose } from "@/hooks/useSheetSwipeToClose";
import "./book-details.css";

export { DETAIL_SHEET_MEDIA };

export function DetailSheet({
  label,
  fallbackTo,
  children,
}: {
  label: string;
  fallbackTo: string;
  children: (close: () => void) => ReactNode;
}) {
  const navigate = useNavigate();
  const sheetRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const closingAnimation = useRef<Animation | null>(null);

  const close = useCallback(() => {
    if (closingAnimation.current) return;

    function leave() {
      if (window.history.state?.idx > 0) {
        navigate(-1);
      } else {
        navigate(fallbackTo, { replace: true });
      }
    }

    const sheet = sheetRef.current;
    if (!sheet || !window.matchMedia(DETAIL_SHEET_MEDIA).matches ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      leave();
      return;
    }

    const animation = sheet.animate(
      [{ transform: getComputedStyle(sheet).transform }, { transform: "translateY(100%)" }],
      { duration: 165, easing: "cubic-bezier(.25, .35, .65, 1)", fill: "forwards" },
    );
    closingAnimation.current = animation;
    void animation.finished.then(leave, () => {
      // Leaving through browser history or navigation cancels this animation.
    });
  }, [fallbackTo, navigate]);

  useEffect(() => {
    const sheet = sheetRef.current;
    const scroller = scrollerRef.current;
    if (!sheet || !scroller) return;
    const phone = window.matchMedia(DETAIL_SHEET_MEDIA);
    if (phone.matches) sheet.focus({ preventScroll: true });

    return () => {
      if (closingAnimation.current) {
        closingAnimation.current.cancel();
        closingAnimation.current = null;
      }
    };
  }, [close]);

  const isClosing = useCallback(() => Boolean(closingAnimation.current), []);
  useSheetSwipeToClose({ sheetRef, scrollerRef, close, isClosing });

  return (
    <section className="rj-detail-sheet" ref={sheetRef} tabIndex={-1} aria-label={label}>
      <div className="rj-detail-scroll" ref={scrollerRef}>
        {children(close)}
      </div>
    </section>
  );
}

export function DetailBack({ label, fallbackTo, onClose }: {
  label: string;
  fallbackTo: string;
  onClose: () => void;
}) {
  return (
    <>
      <Button type="button" variant="ghost" size="icon-lg" className="size-11 md:hidden" aria-label={`Close ${label.toLowerCase()}`} onClick={onClose}>
        <ChevronDown className="size-6" aria-hidden="true" />
      </Button>
      <BackButton fallbackTo={fallbackTo} className="hidden min-h-11 min-w-11 md:inline-flex" />
    </>
  );
}
