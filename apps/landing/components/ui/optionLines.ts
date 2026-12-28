import { Children, isValidElement, type ReactNode } from "react";

// The text of every option of a <select>, one per line. A drawn dropdown (appearance: base-select) is only as wide as the option it
// is showing, so its stylesheet sets these lines under the value, unseen, and the box stays as wide as the longest one.
export function optionLines(children: ReactNode): string {
  const lines: string[] = [];
  const walk = (nodes: ReactNode) =>
    Children.forEach(nodes, (node) => {
      if (!isValidElement<{ children?: ReactNode; label?: string }>(node)) return;
      if (node.type !== "option") return walk(node.props.children);
      const words = Children.toArray(node.props.children).filter((part) => typeof part === "string" || typeof part === "number");
      lines.push(node.props.label ?? words.join(""));
    });
  walk(children);
  return lines.join("\n");
}
