import { createHashHistory, createRootRoute, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { ProjectId } from "@chef/domain";
import { Schema } from "effect";
import { ProjectsPage } from "../pages/projects";
import { desktop } from "../shared/api";
import { SettingsPage } from "../pages/settings";
import { Layout } from "./Layout";

let initialNavigation = true;
const rootRoute = createRootRoute({
  component: Layout,
  notFoundComponent: () => <ProjectsPage projectId="" />,
  beforeLoad: async () => {
    if (!initialNavigation) return;
    initialNavigation = false;
    if (window.location.hash) return;
    const snapshot = await desktop.request({ type: "snapshot" }).catch(() => undefined);
    if (snapshot?.lastProjectId && snapshot.projects.some((project) => project.id === snapshot.lastProjectId)) {
      throw redirect({ to: "/projects/$projectId", params: { projectId: snapshot.lastProjectId }, replace: true });
    }
  },
});
const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: () => <ProjectsPage />,
});

const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId",
  params: { parse: (params) => ({ projectId: Schema.decodeUnknownSync(ProjectId)(params.projectId) }) },
  component: () => <ProjectsPage projectId={projectRoute.useParams().projectId} />,
  errorComponent: () => <ProjectsPage projectId="" />,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});
const routeTree = rootRoute.addChildren([projectsRoute, projectRoute, settingsRoute]);
export const router = createRouter({ routeTree, history: createHashHistory() });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
