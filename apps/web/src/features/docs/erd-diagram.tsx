"use client";

import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";

interface TableNodeData extends Record<string, unknown> {
  name: string;
  fields: string[];
  badges: string[];
}

type TableNodeType = Node<TableNodeData, "table">;

const ports: Record<string, [Position, Position, number?]> = {
  "users-sessions": [Position.Left, Position.Right],
  "users-accounts": [Position.Top, Position.Bottom],
  "sprints-tasks": [Position.Right, Position.Left],
  "users-tasks": [Position.Bottom, Position.Top, 28],
  "users-tasks-assignee": [Position.Bottom, Position.Top, 72],
  "tasks-subtasks": [Position.Left, Position.Top, 80],
  "tasks-task-labels": [Position.Bottom, Position.Top],
  "labels-task-labels": [Position.Left, Position.Right],
  "tasks-activity": [Position.Right, Position.Left],
  "users-activity": [Position.Right, Position.Top],
};

const TableNode = ({ data, id }: NodeProps<TableNodeType>) => (
  <article className="erd-table-node">
    {edges.filter(edge => edge.target === id || edge.source === id).map(edge => {
      const source = edge.source === id;
      const [from, to, offset = 50] = ports[edge.id] ?? [Position.Right,Position.Left, 18 + (edges.indexOf(edge)*11)%68];
      const position = source ? from : to;
      const horizontal = position === Position.Top || position === Position.Bottom;
      return <Handle key={edge.id} id={edge.id} type={source ? "source" : "target"} position={position}
        style={horizontal ? { left: offset + "%" } : { top: offset + "%" }} />;
    })}
    <header>{data.name.replaceAll("_", " ")}</header>
    <div className="erd-fields">
      {data.fields.map((field) => <span key={field}>{field.replaceAll("_", " ")}</span>)}
    </div>
    <footer>{data.badges.map((badge) => <code key={badge}>{badge.replaceAll("_", " ")}</code>)}</footer>
  </article>
);

const nodeTypes = { table: TableNode };

const nodes: TableNodeType[] = [
  {id:"workspaces",type:"table",position:{x:760,y:120},data:{name:"workspaces",fields:["id","name","time_zone","code_enabled","counter"],badges:["PK id"]}},
  {id:"memberships",type:"table",position:{x:1140,y:0},data:{name:"memberships",fields:["workspace_id","user_id","role","suspended"],badges:["PK workspace + user"]}},
  {id:"invitations",type:"table",position:{x:1140,y:325},data:{name:"invitations",fields:["workspace_id","email","role","digest","expires_at"],badges:["PK id"]}},
  {id:"personal_tasks",type:"table",position:{x:-380,y:0},data:{name:"personal_tasks",fields:["user_id","status","priority","due_date","checklist"],badges:["PK id"]}},
  {id:"logbooks",type:"table",position:{x:-380,y:320},data:{name:"logbooks",fields:["user_id","workspace_id?","day","submitted","version"],badges:["PK id"]}},
  {id:"notifications",type:"table",position:{x:-760,y:0},data:{name:"notifications",fields:["user_id","workspace_id?","category","read"],badges:["PK id"]}},
  {id:"preferences",type:"table",position:{x:-760,y:330},data:{name:"preferences",fields:["user_id","scope","settings"],badges:["PK user + scope"]}},
  {id:"push_devices",type:"table",position:{x:-760,y:660},data:{name:"push_devices",fields:["user_id","endpoint","keys"],badges:["PK endpoint"]}},
  {id:"bug_reports",type:"table",position:{x:-380,y:670},data:{name:"bug_reports",fields:["id","user_id","state","attempts","next_attempt_at","provider_id","details"],badges:["PK id"]}},
  {id:"audit_events",type:"table",position:{x:1140,y:660},data:{name:"audit_events",fields:["id","actor_id","workspace_id?","action"],badges:["PK id"]}},

  { id: "users", type: "table", position: { x: 380, y: 244 }, data: { name: "users", fields: ["id · UUID", "email · UNIQUE", "role · user_role"], badges: ["PK id"] } },
  { id: "sessions", type: "table", position: { x: 0, y: 244 }, data: { name: "sessions", fields: ["id · UUID", "user_id · UUID", "token"], badges: ["PK id", "FK user_id"] } },
  { id: "accounts", type: "table", position: { x: 380, y: 0 }, data: { name: "accounts", fields: ["id · UUID", "user_id · UUID", "provider_id"], badges: ["PK id", "FK user_id"] } },
  { id: "verifications", type: "table", position: { x: 0, y: 0 }, data: { name: "verifications", fields: ["id · UUID", "identifier", "expires_at"], badges: ["PK id"] } },
  { id: "sprints", type: "table", position: { x: 0, y: 525 }, data: { name: "sprints", fields: ["id · UUID", "status · sprint_status", "wip_limit_in_progress"], badges: ["PK id", "uq_sprints_single_active"] } },
  { id: "tasks", type: "table", position: { x: 380, y: 520 }, data: { name: "tasks", fields: ["id · UUID", "sprint_id · UUID?", "owner_id · UUID", "assignee_id · UUID?", "status · task_status", "priority · task_priority"], badges: ["PK id", "IDX sprint_id/status/position", "UNIQUE workspace + code", "CHECK chk_tasks_backlog_sprint"] } },
  { id: "subtasks", type: "table", position: { x: 0, y: 884 }, data: { name: "subtasks", fields: ["id · UUID", "task_id · UUID", "is_completed · BOOL"], badges: ["PK id", "FK task_id · CASCADE"] } },
  { id: "labels", type: "table", position: { x: 760, y: 884 }, data: { name: "labels", fields: ["id · UUID", "name · VARCHAR", "color_hex · VARCHAR(7)"], badges: ["PK id", "uq_labels_name_lower"] } },
  { id: "task_labels", type: "table", position: { x: 380, y: 884 }, data: { name: "task_labels", fields: ["task_id · UUID", "label_id · UUID", "assigned_at"], badges: ["PK task_id + label_id", "FK · CASCADE"] } },
  { id: "task_activity_logs", type: "table", position: { x: 760, y: 458 }, data: { name: "task_activity_logs", fields: ["task_id · UUID?", "task_code_snapshot", "task_title_snapshot", "actor_name_snapshot", "created_at"], badges: ["ON DELETE SET NULL", "IDX idx_activity_logs_created_desc", "*_snapshot preserved"] } },
];

const edges: Edge[] = [
  {id:"workspaces-memberships",source:"workspaces",target:"memberships",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-invitations",source:"workspaces",target:"invitations",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-sprints",source:"workspaces",target:"sprints",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-tasks",source:"workspaces",target:"tasks",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-labels",source:"workspaces",target:"labels",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-task_activity_logs",source:"workspaces",target:"task_activity_logs",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-logbooks",source:"workspaces",target:"logbooks",label:"workspace_id",type:"smoothstep"},
  {id:"workspaces-notifications",source:"workspaces",target:"notifications",label:"workspace_id",type:"smoothstep"},
  {id:"users-memberships",source:"users",target:"memberships",label:"user_id",type:"smoothstep"},
  {id:"users-personal_tasks",source:"users",target:"personal_tasks",label:"user_id",type:"smoothstep"},
  {id:"users-logbooks",source:"users",target:"logbooks",label:"user_id",type:"smoothstep"},
  {id:"users-notifications",source:"users",target:"notifications",label:"user_id",type:"smoothstep"},
  {id:"users-preferences",source:"users",target:"preferences",label:"user_id",type:"smoothstep"},
  {id:"users-push_devices",source:"users",target:"push_devices",label:"user_id",type:"smoothstep"},
  {id:"users-bug_reports",source:"users",target:"bug_reports",label:"user_id",type:"smoothstep"},

  { id: "users-sessions", source: "users", target: "sessions", label: "user_id · CASCADE", type: "smoothstep", animated: true },
  { id: "users-accounts", source: "users", target: "accounts", label: "user_id · CASCADE", type: "smoothstep" },
  { id: "sprints-tasks", source: "sprints", target: "tasks", label: "sprint_id · SET NULL", type: "smoothstep", animated: true },
  { id: "users-tasks", source: "users", target: "tasks", label: "owner_id · RESTRICT", type: "smoothstep" },
  { id: "users-tasks-assignee", source: "users", target: "tasks", label: "assignee_id · SET NULL", type: "smoothstep" },
  { id: "tasks-subtasks", source: "tasks", target: "subtasks", label: "task_id · CASCADE", type: "smoothstep", animated: true },
  { id: "tasks-task-labels", source: "tasks", target: "task_labels", label: "task_id · CASCADE", type: "smoothstep" },
  { id: "labels-task-labels", source: "labels", target: "task_labels", label: "label_id · CASCADE", type: "smoothstep" },
  { id: "tasks-activity", source: "tasks", target: "task_activity_logs", label: "task_id · SET NULL", type: "smoothstep", animated: true },
  { id: "users-activity", source: "users", target: "task_activity_logs", label: "actor_id · SET NULL", type: "smoothstep" },
];

export function ErdDiagram() {
  return (
    <div className="erd-canvas" aria-label="Interactive database entity relationship diagram">
      <ReactFlow
        defaultNodes={nodes}
        defaultEdges={edges.map(edge => ({
          ...edge, sourceHandle: edge.id, targetHandle: edge.id,
          label: String(edge.label).split(" · ")[0].replaceAll("_", " "),
          ariaLabel: String(edge.label).replaceAll("_", " "),
        }))}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.1 }}
        minZoom={0.18}
        maxZoom={2}
        nodesDraggable
        panOnDrag
        nodesConnectable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
      >
        <Background color="var(--border-hover)" gap={20} />
        <Controls />
        <MiniMap position="top-right" style={{ width: 132, height: 102 }} pannable zoomable nodeColor="var(--accent)" />
      </ReactFlow>
    </div>
  );
}
