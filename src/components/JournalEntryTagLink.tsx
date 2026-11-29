import { Link, useLocation, useNavigate } from "react-router-dom";
import { JournalTagMenu } from "@/components/JournalTagMenu";
import { Badge } from "@/components/ui/badge";
import { formatJournalTag } from "@/lib/journalTags";
import { cn } from "@/lib/utils";
import type { JournalScopeType } from "@/types";

export function JournalEntryTagLink({ tag, entityType, badge, onClick }: {
  tag: string;
  entityType: JournalScopeType;
  badge?: boolean;
  onClick?: () => void;
}) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const inJournal = pathname === "/library/journal";
  const params = new URLSearchParams(inJournal ? search : "");
  if (!inJournal && entityType !== "Book") params.set("tab", entityType === "Author" ? "authors" : entityType === "Series" ? "series" : "standalone");
  params.delete("entry");
  const filterParams = new URLSearchParams(params);
  filterParams.set("tag", tag);

  const label = formatJournalTag(tag);
  return (
    <JournalTagMenu tag={tag} onAction={(action) => {
      onClick?.();
      params.set("tagAction", action.type);
      params.set("actionTag", tag);
      navigate(`/library/journal?${params}`, { preventScrollReset: inJournal });
    }}>
      {(triggerProps) => {
        const link = (
          <Link {...triggerProps} to={`/library/journal?${filterParams}`} preventScrollReset={inJournal}
            data-journal-tag
            aria-label={`Filter journal by ${label}`}
            className={cn("focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring",
              !badge && "underline decoration-dotted underline-offset-2 hover:text-foreground")}
            onClick={(event) => {
              triggerProps.onClick(event);
              if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onClick?.();
            }}>
            {label}
          </Link>
        );
        return badge ? <Badge variant="outline" asChild>{link}</Badge> : link;
      }}
    </JournalTagMenu>
  );
}
