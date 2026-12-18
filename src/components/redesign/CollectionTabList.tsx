import { Tabs } from "radix-ui";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import "./library-navigation.css";

export function CollectionTabList({ label, tabs, highlighted }: {
  label: string;
  tabs: readonly { label: string; value: string }[];
  highlighted: string;
}) {
  return (
    <div className="rj-redesign">
      <Tabs.List className="rj-library-collections rj-tab-track" aria-label={label}>
        <SlidingIndicator activeSelector="[data-highlighted]" />
        {tabs.map((tab) => (
          <Tabs.Trigger key={tab.value} value={tab.value} data-highlighted={highlighted === tab.value || undefined}>
            <span>{tab.label}</span>
            <span className="rj-library-tab-label-width" aria-hidden="true">{tab.label}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </div>
  );
}
