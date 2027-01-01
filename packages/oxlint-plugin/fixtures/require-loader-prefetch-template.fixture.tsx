// A file has a loader only when the property name is known.
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ensureRouteQueryData } from "@/lib/react-query";

declare const options: {
  queryKey: readonly ["fixture"];
  queryFn: () => Promise<string>;
};

export const Route = createFileRoute("/__fixture/template")({
  component: Page,
  [`loader`]: async ({ context: { queryClient } }) => {
    await ensureRouteQueryData(queryClient, options);
  },
});

function Page() {
  return useSuspenseQuery(options).data;
}
