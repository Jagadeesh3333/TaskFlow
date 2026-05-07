================================================================================
                     TASKFLOW — TEAM TASK MANAGER
                     Full-Stack Web Application
================================================================================

LIVE URL:     [Your Railway URL after deployment]
GITHUB REPO:  [Your GitHub repository URL]

--------------------------------------------------------------------------------
OVERVIEW
--------------------------------------------------------------------------------
TaskFlow is a full-stack team task management application built with Node.js,
Express, SQLite (via better-sqlite3), and a vanilla JS single-page frontend.
It features role-based access control (Admin/Member), project management,
task assignment, and a real-time dashboard.

--------------------------------------------------------------------------------
FEATURES
--------------------------------------------------------------------------------
AUTHENTICATION
  - Signup with name, email, password, and role selection (Admin/Member)
  - JWT-based authentication (7-day token expiry)
  - Secure password hashing with bcryptjs
  - Protected routes requiring valid Bearer token

ROLE-BASED ACCESS CONTROL
  Admin:
    - View and manage ALL projects and tasks across the system
    - Change user roles (promote/demote members)
    - Delete any project or task
    - Add/remove members from any project
  Member:
    - View only projects they are members of
    - Create projects (auto-added as project admin)
    - Update tasks assigned to them or created by them
    - Cannot access Team Members admin panel

PROJECT MANAGEMENT
  - Create, edit, delete projects
  - Project statuses: Active, Completed, Archived
  - Per-project member management with project-level roles (admin/member)
  - Task count and member count per project

TASK MANAGEMENT
  - Create tasks with title, description, priority, assignee, due date
  - Priority levels: Low, Medium, High, Urgent
  - Status tracking: To Do → In Progress → Review → Done
  - Quick complete (click circle to toggle done)
  - List view and Kanban board view
  - Filter by status and priority
  - Overdue detection and highlighting

DASHBOARD
  - Total tasks, in-progress, in-review, completed, overdue counts
  - Project statistics
  - My assigned tasks (pending)
  - Recent activity feed

TEAM MANAGEMENT (Admin only)
  - View all registered users
  - Promote/demote roles inline

--------------------------------------------------------------------------------
TECH STACK
--------------------------------------------------------------------------------
Backend:
  - Node.js + Express 4
  - SQLite via better-sqlite3 (zero-config, file-based, fast)
  - JWT (jsonwebtoken) for authentication
  - bcryptjs for password hashing
  - express-validator for input validation
  - CORS enabled

Frontend:
  - Vanilla JavaScript (no framework dependencies)
  - Single-page application with client-side routing
  - Google Fonts: Syne, DM Sans, JetBrains Mono
  - Dark theme with CSS custom properties
  - Fully responsive design

Deployment:
  - Railway (Node.js environment)
  - SQLite database (persisted via Railway volume or ephemeral)

--------------------------------------------------------------------------------
DATABASE SCHEMA
--------------------------------------------------------------------------------
users
  id, name, email, password (hashed), role (admin|member), created_at

projects
  id, name, description, owner_id, status (active|completed|archived), created_at

project_members
  project_id, user_id, role (admin|member), joined_at
  [Composite primary key: project_id + user_id]

tasks
  id, title, description, project_id, assignee_id, creator_id,
  status (todo|in_progress|review|done), priority (low|medium|high|urgent),
  due_date, created_at, updated_at

--------------------------------------------------------------------------------
API ENDPOINTS
--------------------------------------------------------------------------------
AUTH
  POST /api/auth/signup     - Register new user
  POST /api/auth/login      - Login, receive JWT
  GET  /api/auth/me         - Get current user (auth required)

USERS
  GET  /api/users           - List all users (auth)
  PUT  /api/users/:id/role  - Update user role (admin only)

PROJECTS
  GET  /api/projects                        - List accessible projects
  POST /api/projects                        - Create project
  GET  /api/projects/:projectId             - Project detail + members
  PUT  /api/projects/:projectId             - Update project
  DELETE /api/projects/:projectId           - Delete project
  POST /api/projects/:projectId/members     - Add member
  DELETE /api/projects/:projectId/members/:userId - Remove member

TASKS
  GET  /api/projects/:projectId/tasks      - List tasks (filterable)
  POST /api/projects/:projectId/tasks      - Create task
  PUT  /api/tasks/:taskId                  - Update task
  DELETE /api/tasks/:taskId                - Delete task

DASHBOARD
  GET  /api/dashboard                      - Dashboard stats + recent tasks

--------------------------------------------------------------------------------
DEPLOYMENT GUIDE (Railway)
--------------------------------------------------------------------------------
1. Push this repository to GitHub

2. Go to railway.app → New Project → Deploy from GitHub Repo

3. Select your repository

4. Railway auto-detects Node.js and runs: npm install && node server.js

5. Set Environment Variables in Railway dashboard:
   JWT_SECRET = your_random_secret_here_min_32_chars

6. (Optional) Add a Volume for persistent SQLite storage:
   - Mount path: /app
   - Set DB_PATH=/app/taskflow.db in env vars

7. Your app will be live at: https://[your-app].railway.app

--------------------------------------------------------------------------------
LOCAL DEVELOPMENT
--------------------------------------------------------------------------------
Prerequisites: Node.js 18+

  git clone [your-repo-url]
  cd taskflow
  npm install
  node server.js

Visit: http://localhost:3000

Demo accounts you can create:
  - admin@demo.com / password123 (sign up as Admin)
  - member@demo.com / password123 (sign up as Member)

--------------------------------------------------------------------------------
PROJECT STRUCTURE
--------------------------------------------------------------------------------
taskflow/
├── server.js          Main Express server + all API routes
├── package.json       Dependencies
├── railway.toml       Railway deployment config
├── .gitignore
├── README.txt         This file
└── public/
    └── index.html     Complete single-page frontend application

--------------------------------------------------------------------------------
VALIDATIONS & SECURITY
--------------------------------------------------------------------------------
- All inputs validated with express-validator
- Passwords hashed with bcrypt (salt rounds: 10)
- JWT tokens expire in 7 days
- Foreign key constraints enforced in SQLite
- Role checks on every protected endpoint
- Project membership verified before task access
- Users can only edit tasks they created or are assigned to
- Admins have full system access

================================================================================
