// Public copy only. Never add account or workspace data to this catalogue.
export const guides = {
  "/": {
    label: "Overview",
    title: "TaskFlow | Private Tasks, Scrum Boards & Daily Logbooks",
    heading: "Plan your day and your next sprint",
    description: "Organize private tasks, plan team sprints on a Scrum board and keep a daily logbook. TaskFlow separates your personal work from each shared workspace.",
    sections: [
      ["Start with your own list", "Break a task into steps, set a deadline and check what needs your attention today. Your personal list stays with your account, even after you join a team."],
      ["Plan a sprint together", "Choose work from the backlog, assign it to a teammate and follow the cards through review. At the end of the day, link the work you finished to a logbook entry."],
    ],
  },
  "/personal": {
    label: "Personal tasks",
    title: "Private To-Do Lists and Task Reminders | TaskFlow",
    heading: "Keep a task list of your own",
    description: "Plan personal tasks with checklists, priorities, categories and due dates. See what is due today without sharing your list with a workspace.",
    sections: [
      ["Organize the next step", "Give each task a specific title. Add steps for parts you can finish separately and use categories to group related tasks."],
      ["Review your deadlines", "Check Today for work due in your time zone or switch to the calendar to plan ahead. Completed tasks and deleted items have their own views."],
    ],
  },
  "/journal": {
    label: "Personal logbook",
    title: "Private Daily Logbook and Linked Tasks | TaskFlow",
    heading: "Keep a private daily logbook",
    description: "Write a daily logbook with a title, completed work, blockers and next steps. Link personal tasks to your entry and return to a saved draft.",
    sections: [
      ["Capture work as you go", "Select a date and name the entry. Use the work section for results and the blockers section for problems you want to revisit."],
      ["Connect the details", "Select related tasks from your personal list. If the list is empty, create a personal task first. Your team logbook uses a separate set of tasks."],
    ],
  },
  "/board": {
    label: "Scrum board",
    title: "Scrum Board and Sprint Planning for Teams | TaskFlow",
    heading: "Plan and track a team sprint",
    description: "Move tasks across a Scrum board, assign work and follow sprint progress. Review completed sprints without changing the record.",
    sections: [
      ["Choose a sprint goal", "Start with a short description of the outcome. Move selected backlog items into a planned sprint and check the workload before starting."],
      ["Follow work through review", "Move cards as work progresses. When the sprint ends, decide where unfinished tasks belong and use the completed board as a read-only record."],
    ],
  },
  "/backlog": {
    label: "Backlog",
    title: "Sprint Backlog and Task Activity History | TaskFlow",
    heading: "Decide what belongs in the next sprint",
    description: "Filter the team backlog by status, priority, label or sprint. Review the activity log to understand how a task changed and who changed it.",
    sections: [
      ["Narrow the list", "Choose Backlog and No sprint to find work waiting for a plan. Sort by due date and review priorities with your team."],
      ["Trace a change", "Use the activity log to review task updates. Compare the time and type of each change when a teammate needs context."],
    ],
  },
  "/team-logbook": {
    label: "Team logbook",
    title: "Daily Team Logbooks and Sprint Updates | TaskFlow",
    heading: "Share a daily update with your team",
    description: "Record completed work, blockers and next steps in a workspace logbook. Link sprint tasks and keep unfinished updates in a private draft.",
    sections: [
      ["Write in the right workspace", "Check the workspace and day before you start. Add a short title and select the workspace tasks that explain your progress."],
      ["Submit when ready", "Drafts stay private while you write. Submit the entry to share it with the workspace owner and keep personal notes in your private logbook."],
    ],
  },
  "/members": {
    label: "Workspaces",
    title: "Workspace Invitations and Team Roles | TaskFlow",
    heading: "Invite people to a workspace",
    description: "Create a workspace, invite members by email or share a join code. Manage access separately for each team with Owner, Member and Viewer roles.",
    sections: [
      ["Choose how to invite people", "A shared join code grants Viewer access. Owners can disable or replace the code and invite a specific email address for a different role."],
      ["Review membership", "A person can have different roles in different workspaces. Changing a workspace role never gives the owner access to another person’s private list."],
    ],
  },
  "/inbox": {
    label: "Reminders",
    title: "Task, Sprint and Logbook Reminders | TaskFlow",
    heading: "Choose which reminders to receive",
    description: "Manage reminders for task deadlines, sprint dates and daily logbook entries. Set quiet hours and review important updates in your inbox.",
    sections: [
      ["Plan around deadlines", "Task reminders can arrive a day and an hour before a deadline. Sprint reminders highlight the final day, and logbook prompts follow local time."],
      ["Adjust notifications", "Choose which types of reminders to keep. Use quiet hours to limit interruptions and clear old notifications without deleting the underlying tasks."],
    ],
  },
  "/profile": {
    label: "Profile",
    title: "Profile and Time Zone Settings | TaskFlow",
    heading: "Set up your TaskFlow profile",
    description: "Manage your display name, profile photo, time zone and sign-in details. Learn how your account settings relate to workspace settings.",
    sections: [
      ["Personalize your account", "Choose a recognizable display name and crop your profile photo. Your own picture is separate from the image an owner selects for a workspace."],
      ["Check the local time", "Set your time zone for personal deadlines and daily entries. The server zone is visible for reference, and workspace owners manage their team’s zone."],
    ],
  },
  "/auth": {
    label: "Access rules",
    title: "Account Access and Workspace Permissions | TaskFlow",
    heading: "Understand who can change your work",
    description: "Compare Owner, Member and Viewer permissions in TaskFlow. Learn how account access, task assignments and read-only sprints work.",
    sections: [
      ["Match access to the work", "Owners manage the workspace and its members. Members can update work they own or are assigned. Viewers can follow the board and submit their own daily updates."],
      ["Keep personal work separate", "Your personal tasks and logbook belong to your account. Workspace access applies to that team, and completed sprints stay read-only across roles."],
    ],
  },
  "/docs": {
    label: "API and ERD",
    title: "REST API Reference and Interactive ERD | TaskFlow",
    heading: "Explore the TaskFlow API and data model",
    description: "Explore the OpenAPI reference, HTTP methods and error codes in TaskFlow. See how tasks, users and sprints connect in an interactive database diagram.",
    sections: [
      ["Read an operation", "Use the API reference inside TaskFlow to look up a method, path and response. The request inspector shows the HTTP status and request ID for troubleshooting."],
      ["Follow a relationship", "Switch to the interactive entity relationship diagram to trace the links between tables. Zoom in to inspect fields or zoom out to see the wider data model."],
    ],
  },
  "/support": {
    label: "Help and support",
    title: "TaskFlow Help and Bug Reporting Guide",
    heading: "Report a problem in TaskFlow",
    description: "Find out how to report a bug in TaskFlow, describe the steps to reproduce it and remove sensitive information before sharing a screenshot.",
    sections: [
      ["Describe what happened", "Use Help & support inside TaskFlow. Include the page, the action you took, what you expected and what actually happened. Add your browser and device if relevant."],
      ["Protect private information", "Remove names, email addresses, tokens and confidential task details from screenshots. Never send a password, session cookie or API key in a report."],
    ],
  },
} as const;

export type GuidePath = keyof typeof guides;
export const guidePaths = Object.keys(guides) as GuidePath[];
export function isGuidePath(path: string): path is GuidePath {
  return Object.hasOwn(guides, path);
}
