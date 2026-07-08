import {
  Group,
  Panel,
  Separator,
  type GroupProps,
  type PanelImperativeHandle,
  type PanelProps,
  type SeparatorProps,
} from "react-resizable-panels";

import { cn } from "@/lib/utils";

type ResizablePanelGroupProps = Omit<GroupProps, "orientation"> & {
  direction?: GroupProps["orientation"];
};

export const ResizablePanelGroup = ({ className, direction = "horizontal", ...props }: ResizablePanelGroupProps) => (
  <Group orientation={direction} className={cn("ui-resizable-panel-group", className)} {...props} />
);

export const ResizablePanel = Panel;
export type ResizablePanelRef = PanelImperativeHandle;

export const ResizableHandle = ({ className, ...props }: SeparatorProps) => (
  <Separator className={cn("ui-resizable-handle", className)} {...props}>
    <span className="ui-resizable-handle-grip" />
  </Separator>
);

export type ResizablePanelProps = PanelProps;
