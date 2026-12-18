# TextileFlow

TextileFlow is a runnable MVP for managing textile design requests from the customer brief through AI-assisted matching, designer delivery, marketing review, and operations reporting.

## Stack

- **Frontend:** Next.js 14 App Router, TypeScript, Tailwind CSS, Recharts
- **Backend:** FastAPI, SQLAlchemy, SQLite (`backend/textileflow.db`)
- **Authentication:** JWT bearer tokens, bcrypt password hashes, role checks on every protected API route
- **AI:** Groq `llama-3.3-70b-versatile` JSON mode; guided drafting, keyword-overlap, and checklist fallbacks keep the workflow usable without an API key

## Requirements

- Python 3.10+
- Node.js 18.17+ and npm

## Run locally

Open two terminals from the project root.

### 1. Start the backend on port 8000

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The API is at `http://localhost:8000/api` and interactive docs are at `http://localhost:8000/docs`. Tables are created automatically. The first startup seeds the demo accounts, 15 design-library entries, and four sample requests in `backend/textileflow.db`.

If PowerShell script activation is restricted, use the venv interpreter directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Start the frontend on port 3000

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev -- --hostname 0.0.0.0 --port 3000
```

Open `http://localhost:3000`. `NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000/api`. The backend enables CORS for `http://localhost:3000`; set `FRONTEND_ORIGIN` in `backend/.env` if the frontend origin changes. On the login page, select any demo-account button to fill its credentials.

### Optional Groq AI

Add a Groq API key to `backend/.env`:

```dotenv
GROQ_API_KEY=your-groq-api-key
```

Without a key, or if the Groq request/response fails, matching, request checklists, submission validation, and insights use their local heuristic fallback.

## Demo credentials

| Role | Email | Password |
|---|---|---|
| Super admin | `admin@ccds.com` | `admin123` |
| Marketing | `sales1@ccds.com` | `sales123` |
| Marketing | `sales2@ccds.com` | `sales123` |
| Designer | `designer1@ccds.com` | `design123` |
| Designer | `designer2@ccds.com` | `design123` |
| Designer | `designer3@ccds.com` | `design123` |
| Designer | `designer4@ccds.com` | `design123` |

## Demo click path

1. Sign in as `sales1@ccds.com`. Open the seeded **Coastal Resort Towel Set** request to see existing AI match cards and its timeline.
2. Select **None of these fit, send to design team**. For a fresh brief, use **New request** first; matching runs as the request is created.
3. Sign in as the designer assigned to the request (the assignee is displayed on the marketing request). Open the new task and review the checklist and ambiguities. Select **Start work**.
4. Submit a deliberately thin message, such as “I started a draft.” The failed attempt is saved, shown in the validation panel, and is not forwarded to marketing.
5. Replace it with a complete description covering fabric, GSM, colors, pattern, quantity, and customer requirements. Submit again; the validated work moves to marketing review.
6. Sign in as the marketing user who created the request. Open it and choose **Request changes** with a specific comment.
7. Sign back in as the same designer, open the flagged task, follow the reviewer comment, start the revision, and submit an updated complete description.
8. Return to the request-owning marketing account and choose **Approve & complete**. The completed design is added to the Design Library.
9. Sign in as `admin@ccds.com` to see the request across the dashboard, inspect its timeline, review workload and analytics, reassign tasks, manage team access, and generate aggregate AI insights.

## Routes and data access

- `/login` signs in and routes users to `/marketing`, `/designer`, or `/admin`; demo accounts are available as one-click credential buttons.
- Marketing can browse the approved Design Library at `/marketing/designs`; designers can view completed, approved designs at `/designer/designs`; the super admin can browse the same shared catalog at `/admin/designs`.
- Marketing and designer accounts can update their name and email from `/marketing/profile` and `/designer/profile`. The super admin has no profile editor.
- Marketing, designers, and the super admin have role-appropriate help desk pages. Team requests appear in the super admin inbox at `/admin/inbox` under Help desk, where requests can be resolved or reopened.
- The super admin inbox also lists task-specific conversations. Opening a task shows its message history and lets the admin participate; messages notify the task's sales owner and currently assigned designer.
- Admin messages from a task conversation are addressed privately to either the sales owner or assigned designer; the other participant cannot read them. Standard sales/designer task messages remain shared.
- Designer submissions accept an optional product image (JPEG, PNG, WebP, or GIF, up to 5 MB). Images are stored under `backend/uploads` and carried into the approved Design Library.
- Marketing users can access only their requests, match results, reviewer actions, timeline, and assigned designer name. Marketing APIs do not expose designer lists, workloads, or other users' requests.
- Designers can access only requests assigned to their own account.
- Designer task views expose product specifications without customer identity or quantity. Submissions support an editable interactive draft based on those specifications.
- Each assigned request has a persistent private chat between its sales owner and current designer; messages are isolated by task and refresh while the task is open.
- The super admin can join assigned-task conversations from the admin inbox; task history is grouped by task name.
- Designers see product requirements without customer identity or quantity. The task chat becomes read-only when the request is completed.
- The header notification bell reports assignments, new chat messages, and review/submission updates. Task timelines refresh independently and omit internal designer IDs.
- Assigned tasks due within three days (or overdue) are marked high priority on sales and designer queues. The notification bell creates one deadline alert for each affected task and notifies both the owner and assignee.
- Task detail pages show an animated progress tracker that refreshes while the task is open. Help-desk requests create notifications for active super-admin accounts and open the Help desk tab in the admin inbox.
- Only `super_admin` can access the global request list, team directory, workload, filters, and analytics.
- Frontend role guards improve navigation UX; all authorization and ownership checks are independently enforced by FastAPI.

## API overview

- `POST /api/auth/login`, `GET /api/auth/me`
- Marketing: `/api/requests`, `/api/requests/{id}`, `/reuse`, `/send-to-design`, `/review`
- Designer: `/api/tasks`, `/api/tasks/{id}`, `/draft`, `/start`, `/submit`
- Admin: `/api/admin/stats`, `/workload`, `/requests`, `/requests/{id}/reassign`, `/users`, `/insights`
- Profiles, inbox, design, support, chat, and notifications: `/api/profile`, `/api/admin/inbox`, `/api/design-library`, `/api/designer/designs`, `/api/support`, `/api/admin/support`, `/api/requests/{id}/messages`, `/api/requests/{id}/timeline`, `/api/notifications`

The AI service implementation is in `backend/ai_service.py`; it uses Groq when `GROQ_API_KEY` is configured and local fallbacks otherwise.

## Notes

- Submission AI validation checks the submitted text only; it does not inspect linked files.
- The SQLite database is local demo data. Delete `backend/textileflow.db` to reset it; the next backend startup recreates and reseeds it.
- Replace `JWT_SECRET` in `backend/.env` before exposing the app beyond a local demo.
