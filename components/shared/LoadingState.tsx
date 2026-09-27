import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

interface LoadingStateProps {
  label?: string;
  count?: number;
}

export function LoadingState({ label = "Loading data...", count = 3 }: LoadingStateProps) {
  return (
    <div className="space-y-4 w-full animate-in fade-in-50">
      <div className="flex items-center space-x-2 text-sm text-muted-foreground">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span>{label}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: count }).map((_, i) => (
          <Card key={i} className="p-4">
            <CardHeader className="p-0 pb-2">
              <Skeleton className="h-4 w-1/2" />
            </CardHeader>
            <CardContent className="p-0 pt-2 space-y-2">
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
