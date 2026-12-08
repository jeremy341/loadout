import { Card, EmptyState } from "./ui";

export default function NotAvailableYet({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <EmptyState title="Not available yet" icon="important">
        {children}
      </EmptyState>
    </Card>
  );
}
