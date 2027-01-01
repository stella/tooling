// Passive regression fixture for
// `no-raw-route-query-client/no-raw-route-query-client`.
//
// Each `oxlint-disable-next-line` suppresses a route-loader query pattern the
// rule MUST flag. If the rule regresses, the matching disable becomes unused
// and `--report-unused-disable-directives-severity=error` fails CI.

import * as ReactQuery from "@tanstack/react-query";
import {
  useQuery,
  useQuery as readQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import {
  ensureCriticalQueryData,
  ensureCriticalQueryData as ensureCriticalQueryDataAlias,
  ensureRouteInfiniteQueryData,
  ensureRouteQueryData,
  fetchRouteQuery,
  prefetchNonCriticalQuery,
  prefetchRouteQuery,
} from "@/lib/react-query";

declare const options: {
  queryKey: readonly ["fixture"];
  queryFn: () => Promise<string>;
};
declare const infiniteOptions: {
  queryKey: readonly ["fixture", "infinite"];
  queryFn: () => Promise<string>;
  initialPageParam: null;
  getNextPageParam: () => null;
};

const PendingComponent = () => {
  // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
  useQuery(options);

  // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
  readQuery(options);

  // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
  ReactQuery.useSuspenseQuery(options);

  const queryClient = useQueryClient();
  queryClient.getQueryData(options.queryKey);

  return null;
};

export const Route = createFileRoute("/__fixture")({
  pendingComponent: PendingComponent,
  beforeLoad: ({ context }) => {
    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    context.queryClient.prefetchQuery(options);
  },
  loader: async ({ context: { queryClient } }) => {
    const qc = queryClient;

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client -- fixture: raw loader calls require the route query wrapper
    await qc.ensureQueryData(options);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await ensureCriticalQueryData(queryClient, options);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await ensureCriticalQueryDataAlias(queryClient, options);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await prefetchNonCriticalQuery(queryClient, options, () => undefined);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await queryClient.ensureQueryData(options);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await queryClient.ensureInfiniteQueryData(infiniteOptions);

    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    await queryClient.fetchQuery(options);

    // expect-clean: no-raw-route-query-client/no-raw-route-query-client
    await ensureRouteQueryData(queryClient, options);
    await ensureRouteInfiniteQueryData(queryClient, infiniteOptions);
    await fetchRouteQuery(queryClient, options);
    await prefetchRouteQuery(queryClient, options, () => undefined);
  },
});

const StaticPending = () => {
  // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
  useQuery(options);
  return null;
};

export const staticHooks = createFileRoute("/__fixture/static-hooks")({
  [`pendingComponent`]: StaticPending,
  [`loader`]: ({ context: { queryClient } }) => {
    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    queryClient.fetchQuery(options);
  },
});

export const inlineHooks = createFileRoute("/__fixture/inline-hooks")({
  ["pendingComponent" as const]: () => {
    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    useQuery(options);
    return null;
  },
  ["beforeLoad" as const]: ({ context }) => {
    // oxlint-disable-next-line no-raw-route-query-client/no-raw-route-query-client
    context.queryClient.prefetchQuery(options);
  },
});

declare const pendingComponent: string;
declare const loader: string;
export const variableKeys = {
  [pendingComponent]: () => {
    useQuery(options);
    return null;
  },
  [loader]: (queryClient: ReactQuery.QueryClient) => queryClient.fetchQuery(options),
};
