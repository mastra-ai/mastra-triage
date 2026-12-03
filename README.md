# Triage Nurse

An AI-powered triage assistant for the [Mastra](https://github.com/mastra-ai/mastra) open source framework. This service automates GitHub issue management by classifying, triaging, and syncing issues with Discord conversations.

## Overview

This project runs as a Mastra Cloud deployment and is triggered by GitHub Actions workflows in the main Mastra repository. It uses AI agents to classify issues and assign them to the appropriate engineering squads.

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         GitHub Actions (mastra-ai/mastra)                   │
├─────────────────────────────────────────────────────────────────────────────┤
│  issue-triage.yml          │  Triggered on: issues [opened, reopened]       │
│  cron-discord-triage.yml   │  Triggered on: schedule (cron)                 │
│  cron-discord-github-sync.yml │  Triggered on: schedule (cron)              │
│  cron-github-issues-follow-up.yml │  Triggered on: schedule (cron)          │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    Mastra Cloud (this project)                              │
├─────────────────────────────────────────────────────────────────────────────┤
│  Workflows (GitHub Actions triggered):                                      │
│    • triageWorkflow           → Triage new GitHub issues                    │
│    • discordToGithubWorkflow  → Create GitHub issues from Discord threads   │
│    • discordSyncWorkflow      → Sync Discord messages to GitHub issues      │
│    • githubIssueManagerWorkflow → Add follow-up labels to stale issues      │
│                                                                             │
│  Agents:                                                                    │
│    • classificationAgent      → Labels issues by product area               │
│    • effortImpactAgent        → Estimates effort and impact                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Workflows

### 1. Issue Triage (`triageWorkflow`)

**Trigger:** `issue-triage.yml` — runs when a GitHub issue is opened or reopened

**Flow:**
```
New Issue Created
       │
       ▼
┌──────────────────┐
│ Fetch Issue Data │  ← Get title and body from GitHub API
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Fetch Labels     │  ← Get available labels from GitHub repo
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Classify Area    │  ← AI picks best area labels (e.g., "area: workflows")
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Label Squad      │  ← Derive squad from area (e.g., "trio-tnt")
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Estimate Effort  │  ← AI estimates effort & impact labels
│ & Impact         │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Apply Labels     │  ← Add all labels, post welcome comment
└──────────────────┘
```

**Actions:**
- Adds labels: `status: needs triage`, `[area]`, `[squad]`, `[effort]`, `[impact]`
- Posts a welcome comment with next steps

---

### 2. Discord to GitHub (`discordToGithubWorkflow`)

**Trigger:** `cron-discord-triage.yml` — runs on a cron schedule

**Flow:**
```
Cron Trigger
     │
     ▼
┌─────────────────────┐
│ Fetch Forum Posts   │  ← Get recent threads from Discord help forum
└──────────┬──────────┘
           │
           ▼
     ┌─────┴─────┐
     │  For Each │
     │   Post    │
     └─────┬─────┘
           │
           ▼
┌─────────────────────┐
│ Check Existing Issue│  ← Search GitHub for existing issue with post ID
└──────────┬──────────┘
           │
     ┌─────┴─────┐
     │  Branch   │
     └─────┬─────┘
           │
    ┌──────┼──────────────┐
    │      │              │
    ▼      ▼              ▼
[Has     [No Issue &    [No Issue &
Issue]   No skip-github  Has skip-github
         tag]            tag]
  │         │              │
  │         ▼              │
  │   ┌───────────────┐    │
  │   │Fetch Discord  │    │
  │   │Content + Images│   │
  │   └───────┬───────┘    │
  │           │            │
  │           ▼            │
  │   ┌───────────────┐    │
  │   │ Classify Area │ ← AI picks best area labels
  │   └───────┬───────┘    │
  │           │            │
  │           ▼            │
  │   ┌───────────────┐    │
  │   │ Label Squad   │ ← Derive squad from area
  │   └───────┬───────┘    │
  │           │            │
  │           ▼            │
  │   ┌───────────────┐    │
  │   │Estimate Effort│ ← AI estimates effort & impact
  │   │& Impact       │    │
  │   └───────┬───────┘    │
  │           │            │
  │           ▼            │
  │   ┌───────────────┐    │
  │   │Create GitHub  │    │
  │   │Issue          │    │
  │   └───────┬───────┘    │
  │           │            │
  │           ▼            │
  │   ┌───────────────┐    │
  │   │Post Discord   │ ← Reply to thread with issue link
  │   │Message        │    │
  │   └───────────────┘    │
  │                        │
  └────────────────────────┘
```

**Actions:**
- Creates GitHub issues from Discord help forum threads
- Labels issues: `status: needs triage`, `discord`, `[area]`, `[squad]`, `[effort]`, `[impact]`
- Posts a reply to the Discord thread with the GitHub issue link

---

### 3. Discord Sync (`discordSyncWorkflow`)

**Trigger:** `cron-discord-github-sync.yml` — runs on a cron schedule

**Flow:**
```
Cron Trigger
      │
      ▼
┌──────────────────────┐
│ Fetch Issues with    │  ← Get open issues with "discord" label
│ "discord" Label      │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ Filter by Status     │  ← Only "waiting for author" or "needs reproduction"
└──────────┬───────────┘
           │
           ▼
     ┌─────┴─────┐
     │  For Each │  (concurrency: 10)
     │   Issue   │
     └─────┬─────┘
           │
           ▼
┌──────────────────────┐
│ Extract Discord      │  ← Parse thread ID from issue body
│ Thread ID            │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ Fetch Discord        │  ← Get messages after last synced message
│ Messages             │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ Update/Create Sync   │  ← Collapsible comment with all Discord messages
│ Comment              │
└──────────────────────┘
```

**Actions:**
- Syncs new Discord messages to GitHub issues as a collapsible comment
- Tracks last synced message to avoid duplicates
- Records whether last author is a Mastra team member

---

### 4. GitHub Issue Manager (`githubIssueManagerWorkflow`)

**Trigger:** `cron-github-issues-follow-up.yml` — runs on a cron schedule

**Flow:**
```
Cron Trigger
      │
      ▼
┌─────────────────────────┐
│ Fetch Issues with       │  ← "waiting for author" or "needs reproduction"
│ Status Labels           │
└──────────┬──────────────┘
           │
           ▼
     ┌─────┴─────┐
     │  For Each │  (concurrency: 10)
     │   Issue   │
     └─────┬─────┘
           │
           ▼
┌─────────────────────────┐
│ Check Last Comment      │  ← Is last commenter a Mastra team member?
│ Author                  │
└──────────┬──────────────┘
           │
           ▼
┌─────────────────────────┐
│ Check Discord Sync      │  ← Is last Discord author a team member?
│ Tracker                 │
└──────────┬──────────────┘
           │
     ┌─────┴─────┐
     │Last author│
     │is NOT team│
     │ member?   │
     └─────┬─────┘
           │
           ▼
┌─────────────────────────┐
│ Add "status: needs      │  ← Flag for team to follow up
│ follow up" Label        │
└─────────────────────────┘
```

**Actions:**
- Monitors issues waiting for author response
- Adds `status: needs follow up` label when user has replied
- Checks both GitHub comments and synced Discord messages

---

## Agents

### Classification Agent

Used by both `triageWorkflow` and `discordToGithubWorkflow` to classify issues.

**Model:** `mastra/openai/gpt-4o-mini` (via Mastra Gateway)

**Capabilities:**
- Analyzes issue/thread title and content
- Picks all appropriate area labels with confidence levels
- Returns: `labels[]`, `reasoning`

### Effort/Impact Agent

Used by both `triageWorkflow` and `discordToGithubWorkflow` to estimate issue complexity.

**Model:** `mastra/openai/gpt-4o-mini` (via Mastra Gateway)

**Capabilities:**
- Estimates effort required to resolve the issue
- Estimates impact/value of resolving the issue
- Returns: `effortLabel`, `impactLabel`, `reasoning`

---

## Engineering Squads

| Squad | Areas of Ownership |
|-------|-------------------|
| **trio-tnt** | Workflows, Networks, Storage, RAG, Streaming, Server Cache, Pubsub |
| **trio-wp** | Playground, CI/Tests, Bundler, Deployer, CLI, Client SDK |
| **trio-tb** | Agents, Tools, Memory, MCP, Processors |
| **trio-tron** | Voice, Cloud Admin, Cloud Runner, Cloud Builder, Cloud Infrastructure |
| **trio-tracery** | Evals, Observability |
| **Growth** | Examples, Docs, Website, Analytics |

---

## Project Structure

```
src/mastra/
├── index.ts                 # Mastra instance configuration
├── constants.ts             # Product areas and ownership definitions
├── constants/
│   └── members.ts           # GitHub org members
├── agents/
│   ├── classification.ts    # Classification & effort/impact agents
│   └── moderation.ts        # Discord moderation agent
├── workflows/
│   ├── triage.ts            # GitHub issue triage workflow
│   ├── discordSync/         # Discord → GitHub message sync workflow
│   │   └── index.ts
│   ├── discordToGithub/     # Discord → GitHub issue creation workflow
│   │   ├── index.ts         # Main workflow
│   │   └── createGithubIssue.ts  # Sub-workflow: create issue & post to Discord
│   ├── classification/      # Issue classification workflow
│   │   └── index.ts         # Classify area, squad, effort & impact
│   └── githubIssueManager/  # Issue follow-up management workflow
│       ├── index.ts
│       └── helpers.ts       # Discord sync comment helpers
├── shared/
│   ├── discord.ts           # Discord client singleton
│   ├── github.ts            # GitHub client & label fetching
│   └── post.ts              # Discord post schema
└── tools/
    └── fetchForumPosts.ts   # Discord forum fetching tool
```

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `DISCORD_CONNECTION_ID` | Mastra Connect connection ID for the Discord bot used on the Mastra server |
| `GITHUB_CONNECTION_ID` | Mastra Connect connection ID for the GitHub account used for issue management |
| `MASTRA_PLATFORM_ACCESS_TOKEN` | Mastra platform access token, used by `@mastra/connect` to call the Connect proxy |
| `MASTRA_PROJECT_ID` | Mastra platform project that owns the Connect connections |
| `MASTRA_JWT_SECRET` | JWT secret for Mastra Cloud authentication |
| `MASTRA_GATEWAY_API_KEY` | Mastra Gateway API key, used for all agent model calls (`mastra/...` models) |
| `MASTRA_DEV` | Set to `"true"` for debug logging |

### GitHub access (Mastra Connect)

GitHub credentials are managed by [Mastra Connect](https://mastra.ai/docs/mastra-platform/connect) instead of a personal access token:

```bash
# Create a platform access token, save it as MASTRA_PLATFORM_ACCESS_TOKEN
mastra auth tokens create triage-nurse

# Authorize the GitHub account (installs the Mastra GitHub App)
mastra connect add github

# Print the connection ID (mastra connect list only shows status)
node --env-file=.env -e "import('@mastra/connect').then(async ({ ConnectClient }) => console.log(await new ConnectClient().listConnections({ providerKeys: ['github'] })))"
```

Set `GITHUB_CONNECTION_ID` to the connection's `id` (e.g. `git_...`). GitHub connections are GitHub App installations, so the app never receives a token: Octokit's requests are sent through the Connect proxy, which authenticates them on the platform. The GitHub App must be installed on `mastra-ai/mastra` with issue read/write access.

### Discord access (Mastra Connect)

The Discord bot token is also stored in Mastra Connect. Run `mastra connect add discord` and paste the bot token from the [Discord Developer Portal](https://discord.com/developers/applications) (the bot needs the **Message Content Intent**). Find the connection ID with the same `listConnections` command, using `providerKeys: ['discord']`, and set it as `DISCORD_CONNECTION_ID`.

The app fetches the bot token with `credential()` from `@mastra/connect` when it starts its Discord client. Rotating the token in Connect takes effect after a restart.

---

## Development

```bash
# Install dependencies
pnpm install

# Run in development mode
pnpm dev

# Build for production
pnpm build
```

---

## Related Repositories

- [mastra-ai/mastra](https://github.com/mastra-ai/mastra) — Main Mastra framework (contains the GitHub Actions triggers)

---

_Mastra Code was here._
