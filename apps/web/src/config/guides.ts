// Public copy only. Never add account or workspace data to this catalogue.
export const guides = {
  "/": {
    label: "Overview",
    title: "TaskFlow | Personal Tasks, Scrum Boards & Daily Logbooks",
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
      ["Try a checklist for a job application", "Create a task called “Apply for the design role” and set the closing date. Add separate steps to update your portfolio, check the cover letter and submit the application."],
      ["Find work you missed", "If the task disappears from Today, check Overdue and Completed. Review the due date before moving it to a new day. You can also look in Trash for a task you removed."],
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
      ["Write a useful next step", "Instead of “Worked on portfolio,” try “Finished the project summary. Waiting for approval to share the screenshots. Tomorrow I’ll prepare a version without client names.”"],
      ["Pick up where you left off", "Start the next day by reviewing the previous entry. Turn an unfinished step into a personal task if you need a due date, then link it to the new entry."],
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
      ["Turn a goal into cards", "For a sprint goal like “Customers can reset a password,” create separate cards for sending the email, opening the reset form and testing an expired link. Assign each card to the person responsible."],
      ["Check a card that will not move", "Check whether the sprint is complete, whether your role allows edits and whether the card can move directly to that column. If a teammate just updated it, reload the board before trying again."],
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
      ["Separate urgent work from planned work", "A high priority tells you what matters. A sprint assignment tells you when the team has committed to it. Check capacity before moving an urgent item into the plan."],
      ["Read a historical task title", "Activity entries preserve the task code and title at the time of the change. When a task has been renamed, use its code to match the old entry to the current card."],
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
      ["Describe a blocker clearly", "Name the decision or resource you need. For example, “I tested the export on desktop. I need a sample file from support to reproduce the mobile issue.” Attach the relevant task so the owner can follow up."],
      ["Keep the board current", "A daily update explains what happened. Move the related card on the Scrum board separately so the team can see its current status."],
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
      ["Invite a new teammate", "For someone who needs to update assigned tasks, send a Member invitation to the email they use for TaskFlow. Ask them to check which workspace is selected after accepting."],
      ["Retire a shared code", "When a group has joined, disable the code or replace it before inviting another group. Review the member list separately to remove anyone who no longer needs access."],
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
      ["Check a missing reminder", "Review the task deadline, your profile time zone and the reminder category. If you expect a device notification, check whether that browser allows notifications from TaskFlow."],
      ["Allow time for delivery", "TaskFlow checks upcoming deadlines periodically. A task added shortly before it is due may miss a check. Use the Today view to review time-sensitive work directly."],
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
      ["Review your profile after moving", "If a task appears on the wrong day, compare its original due time with your current time zone. Check tasks near midnight first, when a time difference can change the calendar date."],
      ["Identify the correct account", "Before changing your email, check the profile name and active account. If you only need a different team name or picture, open that workspace’s settings instead."],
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
      ["Choose the smallest role that fits", "A colleague who only follows progress can join as a Viewer. Choose Member when they need to update assigned work. Reserve Owner access for people responsible for managing the workspace."],
      ["Check an access problem", "If a button is unavailable, confirm your account, selected workspace and role. For a task, check the assignee and sprint status before asking the workspace owner to review access."],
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
      ["Trace a backlog filter", "Look up GET /api/v1/tasks. A backlog query combines status=BACKLOG with sprintId=null. Compare the sprint field in the response with the relationship between tasks and sprints in the diagram."],
      ["Understand a failed update", "A 403 response points to a permission check. A 409 can mean that the sprint has already finished. Read the error code before retrying an update and keep the request ID for support."],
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
      ["Give a reproducible example", "“On a phone in landscape mode, open Personal tasks and select Upcoming. The last row covers the date picker. Rotating back to portrait makes it visible again.” This describes the steps, outcome and a useful comparison."],
      ["Include the time of the problem", "If the problem happens only occasionally, include the approximate time and time zone. A request ID can help locate the event without sharing the contents of a private task."],
    ],
  },
} as const;

export type GuidePath = keyof typeof guides;
export const guidePaths = Object.keys(guides) as GuidePath[];
export function isGuidePath(path: string): path is GuidePath {
  return Object.hasOwn(guides, path);
}
