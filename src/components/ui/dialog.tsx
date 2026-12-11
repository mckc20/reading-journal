"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HeadingInfo, HeadingInfoDismissContext } from "@/components/ui/heading-info"
import { XIcon } from "lucide-react"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

const DialogTrigger = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Trigger>
>(function DialogTrigger({
  ...props
}, ref) {
  return <DialogPrimitive.Trigger ref={ref} data-slot="dialog-trigger" {...props} />
})

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

const DialogClose = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Close>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Close>
>(function DialogClose({
  ...props
}, ref) {
  return <DialogPrimitive.Close ref={ref} data-slot="dialog-close" {...props} />
})

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function DialogOverlay({
  className,
  ...props
}, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-foreground/18 duration-150 supports-backdrop-filter:backdrop-blur-sm data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
})

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    closeDisabled?: boolean
    closeLabel?: string
    closeActions?: React.ReactNode
    overlayClassName?: string
  }
>(function DialogContent({
  className,
  children,
  closeDisabled,
  closeLabel = "Close",
  closeActions,
  overlayClassName,
  onPointerDownOutside,
  onEscapeKeyDown,
  ...props
}, ref) {
  const dismissHeadingInfo = React.useRef<(() => void) | null>(null)

  function dismissInfo(event: Event) {
    if (!dismissHeadingInfo.current) return
    // Dismiss the open tooltip before an outside tap or Escape can dismiss the dialog.
    event.preventDefault()
    dismissHeadingInfo.current()
  }

  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Content
        ref={ref}
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-none -translate-x-1/2 -translate-y-1/2 gap-5 overflow-y-auto rounded-[var(--dialog-radius)] border border-border bg-popover p-5 text-sm text-popover-foreground shadow-[var(--shadow-popover)] duration-150 overscroll-contain outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 [&>[data-slot=dialog-title]]:pr-7",
          className
        )}
        {...props}
        onPointerDownOutside={event => {
          dismissInfo(event)
          onPointerDownOutside?.(event)
        }}
        onEscapeKeyDown={event => {
          dismissInfo(event)
          onEscapeKeyDown?.(event)
        }}
      >
        <HeadingInfoDismissContext.Provider value={dismissHeadingInfo}>
          {children}
        </HeadingInfoDismissContext.Provider>
        <div className="absolute top-[var(--dialog-close-top,0.5rem)] right-[var(--dialog-close-right,0.5rem)] z-10 flex items-center gap-0.5">
          {closeActions}
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button type="button" variant="ghost" size="icon" className="rounded-full" aria-label={closeLabel} disabled={closeDisabled}>
              <XIcon aria-hidden="true" />
            </Button>
          </DialogPrimitive.Close>
        </div>
      </DialogPrimitive.Content>
    </DialogPortal>
  )
})

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 pr-7", className)}
      {...props}
    />
  )
}

function DialogActionRow(props: React.ComponentProps<"div">) {
  return <div data-slot="dialog-actions" {...props} />
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <DialogActionRow
      data-slot="dialog-footer"
      className={cn(
        "-mx-5 -mb-5 rounded-b-[var(--dialog-radius)] border-t bg-muted/45 p-5",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </DialogActionRow>
  )
}

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title> & { info?: React.ReactNode; infoLabel?: string }
>(function DialogTitle({
  className,
  info,
  infoLabel,
  ...props
}, ref) {
  const title = (
    <DialogPrimitive.Title
      ref={ref}
      data-slot="dialog-title"
      className={cn(
        "font-heading text-xl leading-tight font-medium",
        className
      )}
      {...props}
    />
  )
  if (!info) return title

  return (
    <div className="flex min-w-0 items-center gap-1" data-slot="dialog-title-with-info">
      {title}
      <HeadingInfo label={infoLabel}>{info}</HeadingInfo>
      <DialogDescription className="sr-only">{info}</DialogDescription>
    </div>
  )
})

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function DialogDescription({
  className,
  ...props
}, ref) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
})

export {
  Dialog,
  DialogActionRow,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
