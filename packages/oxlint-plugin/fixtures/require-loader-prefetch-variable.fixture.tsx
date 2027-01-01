// A file has a loader only when the property name is known.
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ensureRouteQueryData } from "@/lib/react-query";

declare const loader: string;
declare const options: {
  queryKey: readonly ["fixture"];
  queryFn: () => Promise<string>;
};

export const Route = createFileRoute("/__fixture/variable")({
  component: Page,
  [loader]: async ({ context: { queryClient } }) => {
    await ensureRouteQueryData(queryClient, options);
  },
});

function Page() {
  // oxlint-disable-next-line require-loader-prefetch/require-loader-prefetch -- a variable does not establish a loader
  return useSuspenseQuery(options).data;
}
