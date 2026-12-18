import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { ContextMenu } from "radix-ui";
import type { JournalTagAction } from "@/components/JournalTagDialogs";
import { formatJournalTag } from "@/lib/journalTags";

export function JournalTagMenu({ tag, onActivate, onAction, children }: {
  tag: string;
  onActivate?: () => void;
  onAction: (action: JournalTagAction, trigger: HTMLElement | null) => void;
  children: (props: {
    "aria-description": string;
    onClick: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  }) => ReactNode;
}) {
  const trigger = useRef<HTMLSpanElement>(null);
  const menuOpen = useRef(false);
  const mouseHold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const pendingAction = useRef<JournalTagAction["type"] | null>(null);
  const label = formatJournalTag(tag);
  const description = "Press and hold or press Shift+F10 for tag actions.";

  function clearHold() {
    window.clearTimeout(mouseHold.current?.timer);
    mouseHold.current = null;
  }

  useEffect(() => clearHold, []);

  function handleClick(event: MouseEvent<HTMLElement>) {
    if (menuOpen.current || held.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onActivate?.();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Enter" || event.key === " ") held.current = false;
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: bounds.left,
      clientY: bounds.bottom,
    }));
  }

  return (
    <ContextMenu.Root onOpenChange={(open) => { menuOpen.current = open; }}>
      <ContextMenu.Trigger ref={trigger} className="relative z-[2] inline-flex min-w-0 max-w-full select-none"
        onPointerDown={(event) => {
          held.current = false;
          if (menuOpen.current || event.pointerType !== "mouse" || event.button !== 0 || event.ctrlKey) return;
          const { currentTarget, clientX, clientY } = event;
          mouseHold.current = {
            x: clientX,
            y: clientY,
            timer: window.setTimeout(() => {
              held.current = true;
              currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY }));
            }, 700),
          };
        }}
        onPointerMove={(event) => {
          const press = mouseHold.current;
          if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) clearHold();
        }}
        onPointerCancel={clearHold} onPointerLeave={clearHold} onPointerUp={clearHold} onContextMenu={clearHold}>
        {children({ "aria-description": description, onClick: handleClick, onKeyDown: handleKeyDown })}
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="rj-add-menu" collisionPadding={12} aria-label={`Actions for ${label}`}
          onCloseAutoFocus={(event) => {
            const action = pendingAction.current;
            if (!action) return;
            event.preventDefault();
            pendingAction.current = null;
            onAction({ type: action, tag }, trigger.current?.querySelector<HTMLElement>("button, a") ?? null);
          }}>
          <ContextMenu.Item onSelect={() => { pendingAction.current = "edit"; }}>
            <Pencil size={16} aria-hidden="true" />Edit
          </ContextMenu.Item>
          <ContextMenu.Item className="text-destructive" onSelect={() => { pendingAction.current = "delete"; }}>
            <Trash2 size={16} aria-hidden="true" />Delete
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
