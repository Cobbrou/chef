import { type ChefApp, definePlugin, type Mission } from "@chef/plugin-sdk/app";
import { Badge } from "@chef/ui/components/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@chef/ui/components/empty";

const columns = ["Needs you", "Working", "Done"] as const;

const board = (chef: ChefApp) =>
  function Board() {
    const snapshot = chef.useSnapshot();

    if (snapshot === null) return null;

    const columnOf = (mission: Mission): (typeof columns)[number] => {
      const status = snapshot.activity.find((item) => item.missionId === mission.id)?.status;

      return status === "awaiting-approval" ? "Needs you" : status ? "Working" : "Done";
    };

    const missions = snapshot.missions.filter((mission) => mission.archivedAt === null);

    if (missions.length === 0)
      return (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No missions yet</EmptyTitle>
            <EmptyDescription>Each mission you start shows up here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      );

    return (
      <div className="board">
        {columns.map((column) => {
          const found = missions.filter((mission) => columnOf(mission) === column);

          return (
            <section key={column} aria-label={column}>
              <h2>
                {column} <Badge variant="secondary">{found.length}</Badge>
              </h2>
              {found.map((mission) => (
                <a key={mission.id} href={chef.href({ type: "mission", missionId: mission.id })}>
                  {mission.name}
                </a>
              ))}
            </section>
          );
        })}
      </div>
    );
  };

export default definePlugin((chef) => {
  chef.page({ id: "board", title: "Board", sidebar: true, component: board(chef) });

  chef.styles(`
    .board {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 24px;
      padding: 24px;
    }
    .board section { display: grid; align-content: start; gap: 8px; }
    .board h2 { font-size: 14px; font-weight: 500; }
    .board a {
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--card);
      font-size: 14px;
    }
    .board a:hover { background: var(--hover); }
  `);
});
