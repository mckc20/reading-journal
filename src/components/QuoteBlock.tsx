import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface QuoteBlockProps {
  children: ReactNode;
  attribution?: ReactNode;
  actions?: ReactNode;
  className?: string;
  contentClassName?: string;
  attributionClassName?: string;
  markClassName?: string;
}

const defaultQuoteMarkClassName = "font-serif text-4xl font-semibold leading-none text-primary";
const QuoteMarkStyleContext = createContext(defaultQuoteMarkClassName);

export function ClosingQuoteMark() {
  const markClassName = useContext(QuoteMarkStyleContext);
  return (
    <span data-quote-closing aria-hidden="true" className={cn(markClassName, "relative top-0.5 ms-1.5 align-middle leading-[0]")}>
      {"\u2060”"}
    </span>
  );
}

export default function QuoteBlock({
  children,
  attribution,
  actions,
  className,
  contentClassName,
  attributionClassName,
  markClassName,
}: QuoteBlockProps) {
  const contentRef = useRef<HTMLQuoteElement>(null);
  const [closingMarkTarget, setClosingMarkTarget] = useState<Element | null>(null);

  useLayoutEffect(() => {
    const markdownBlocks = contentRef.current?.querySelectorAll(".journal-markdown");
    const markdown = markdownBlocks?.[markdownBlocks.length - 1];
    if (!markdown) {
      setClosingMarkTarget(null);
      return;
    }
    // Find the last text block even if a list, image or divider ends the Markdown.
    const walker = document.createTreeWalker(markdown, NodeFilter.SHOW_TEXT);
    let text = walker.lastChild();
    while (text && (!text.textContent?.trim() || text.parentElement?.closest("[data-quote-closing]"))) {
      text = walker.previousNode();
    }
    setClosingMarkTarget(
      text?.parentElement?.closest("p, li, td, th, pre, h1, h2, h3, h4, h5, h6, blockquote, div") ?? null,
    );
  }, [children]);

  const quotationMarkClassName = cn(defaultQuoteMarkClassName, markClassName);

  return (
    <figure className={cn("grid grid-cols-[max-content_minmax(0,1fr)] gap-x-1.5", className)}>
      <span aria-hidden="true" className={quotationMarkClassName}>“</span>
      <div className="min-w-0">
        <blockquote
          ref={contentRef}
          className={cn(
            "font-heading text-base leading-7 text-foreground",
            contentClassName,
          )}
        >
          <QuoteMarkStyleContext.Provider value={quotationMarkClassName}>
            {children}
            {closingMarkTarget && createPortal(<ClosingQuoteMark />, closingMarkTarget)}
          </QuoteMarkStyleContext.Provider>
        </blockquote>
        {(attribution || actions) && (
          <figcaption
            className={cn(
              "mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground",
              attributionClassName,
            )}
          >
            <div className="min-w-0">{attribution}</div>
            {actions}
          </figcaption>
        )}
      </div>
    </figure>
  );
}
