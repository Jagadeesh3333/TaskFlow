const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const { body, validationResult } = require('express-validator');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'taskflow_super_secret_key_2024';

// --- Database File Setup ---
const DB_FILE = path.join(__dirname, 'taskflow.json');

function initializeDb() {
  if (!fs.existsSync(DB_FILE)) {
    const initialData = {
      users: [],
      projects: [],
      projectMembers: [],
      tasks: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
  }
}

function readDb() {
  try {
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(data);
  } catch {
    return { users: [], projects: [], projectMembers: [], tasks: [] };
  }
}

function writeDb(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

initializeDb();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Auth Middleware ---
const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }
  try {
    const token = authHeader.split(' ')[1];
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

const handleValidation = (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ errors: errors.array() });
    return true;
  }
  return false;
};

// ═══════════════════════════════════════
// AUTH ROUTES
// ═══════════════════════════════════════

// POST /api/auth/signup
app.post('/api/auth/signup', [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters')
], (req, res) => {
  if (handleValidation(req, res)) return;

  const { name, email, password } = req.body;
  const db = readDb();

  const existing = db.users.find(u => u.email === email);
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const hashed = bcrypt.hashSync(password, 10);
  const user = {
    id: Date.now(),
    name,
    email,
    password: hashed,
    role: 'member',
    created_at: new Date().toISOString()
  };

  db.users.push(user);
  writeDb(db);

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  const { password: _, ...safeUser } = user;
  res.status(201).json({ token, user: safeUser });
});

// POST /api/auth/login
app.post('/api/auth/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty()
], (req, res) => {
  if (handleValidation(req, res)) return;

  const { email, password } = req.body;
  const db = readDb();
  const user = db.users.find(u => u.email === email);

  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  const { password: _, ...safeUser } = user;
  res.json({ token, user: safeUser });
});

// GET /api/auth/me
app.get('/api/auth/me', authenticate, (req, res) => {
  const db = readDb();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const { password: _, ...safeUser } = user;
  res.json(safeUser);
});

// ═══════════════════════════════════════
// DASHBOARD ROUTE  ← THIS WAS MISSING!
// ═══════════════════════════════════════

// GET /api/dashboard
app.get('/api/dashboard', authenticate, (req, res) => {
  const db = readDb();

  // Get projects accessible to this user
  let myProjects = [];
  if (req.user.role === 'admin') {
    myProjects = db.projects;
  } else {
    const memberProjectIds = db.projectMembers
      .filter(m => m.user_id === req.user.id)
      .map(m => m.project_id);
    myProjects = db.projects.filter(p => memberProjectIds.includes(p.id));
  }

  const projectIds = myProjects.map(p => p.id);
  const allMyTasks = db.tasks.filter(t => projectIds.includes(t.project_id));

  // taskStats - what frontend expects
  const taskStats = {
    total: allMyTasks.length,
    in_progress: allMyTasks.filter(t => t.status === 'in_progress').length,
    review: allMyTasks.filter(t => t.status === 'review').length,
    done: allMyTasks.filter(t => t.status === 'done').length,
    todo: allMyTasks.filter(t => t.status === 'todo').length,
    overdue: allMyTasks.filter(t =>
      t.due_date && new Date(t.due_date) < new Date() && t.status !== 'done'
    ).length
  };

  // projectStats - what frontend expects
  const projectStats = {
    total: myProjects.length,
    active: myProjects.filter(p => p.status === 'active').length
  };

  // myTasks - tasks assigned to current user
  const myTasks = db.tasks
    .filter(t => t.assignee_id === req.user.id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 10)
    .map(t => {
      const project = db.projects.find(p => p.id === t.project_id);
      return {
        ...t,
        project_name: project?.name || 'Unknown'
      };
    });

  // recentTasks - last 10 tasks across all my projects
  const recentTasks = [...allMyTasks]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 10)
    .map(t => {
      const assignee = t.assignee_id ? db.users.find(u => u.id === t.assignee_id) : null;
      const project = db.projects.find(p => p.id === t.project_id);
      return {
        ...t,
        assignee_name: assignee?.name || null,
        project_name: project?.name || 'Unknown'
      };
    });

  res.json({
    taskStats,
    projectStats,
    myTasks,
    recentTasks
  });
});

// ═══════════════════════════════════════
// USER ROUTES
// ═══════════════════════════════════════

// GET /api/users
app.get('/api/users', authenticate, (req, res) => {
  const db = readDb();
  const users = db.users.map(u => {
    const { password, ...safe } = u;
    return safe;
  }).sort((a, b) => a.name.localeCompare(b.name));
  res.json(users);
});

// PUT /api/users/:id/role
app.put('/api/users/:id/role', authenticate, requireAdmin, [
  body('role').isIn(['admin', 'member'])
], (req, res) => {
  if (handleValidation(req, res)) return;
  const { role } = req.body;
  const db = readDb();
  const user = db.users.find(u => u.id === parseInt(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.role = role;
  writeDb(db);
  res.json({ message: 'Role updated' });
});

// ═══════════════════════════════════════
// PROJECT ROUTES
// ═══════════════════════════════════════

// GET /api/projects
app.get('/api/projects', authenticate, (req, res) => {
  const db = readDb();
  let projects = [];

  if (req.user.role === 'admin') {
    projects = db.projects.map(p => {
      const owner = db.users.find(u => u.id === p.owner_id);
      const taskCount = db.tasks.filter(t => t.project_id === p.id).length;
      const memberCount = db.projectMembers.filter(m => m.project_id === p.id).length;
      return { ...p, owner_name: owner?.name, task_count: taskCount, member_count: memberCount };
    });
  } else {
    const memberProjects = db.projectMembers.filter(m => m.user_id === req.user.id).map(m => m.project_id);
    projects = db.projects.filter(p => memberProjects.includes(p.id)).map(p => {
      const owner = db.users.find(u => u.id === p.owner_id);
      const taskCount = db.tasks.filter(t => t.project_id === p.id).length;
      const memberCount = db.projectMembers.filter(m => m.project_id === p.id).length;
      return { ...p, owner_name: owner?.name, task_count: taskCount, member_count: memberCount };
    });
  }

  res.json(projects.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
});

// POST /api/projects
app.post('/api/projects', authenticate, [
  body('name').trim().notEmpty().withMessage('Project name is required'),
  body('description').optional().trim()
], (req, res) => {
  if (handleValidation(req, res)) return;
  const { name, description } = req.body;
  const db = readDb();

  const project = {
    id: Date.now(),
    name,
    description: description || '',
    owner_id: req.user.id,
    status: 'active',
    created_at: new Date().toISOString()
  };

  db.projects.push(project);
  db.projectMembers.push({
    project_id: project.id,
    user_id: req.user.id,
    role: 'admin',
    joined_at: new Date().toISOString()
  });
  writeDb(db);

  res.status(201).json(project);
});

// GET /api/projects/:projectId
app.get('/api/projects/:projectId', authenticate, (req, res) => {
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  if (!member && req.user.role !== 'admin') return res.status(403).json({ error: 'Access denied' });

  const project = db.projects.find(p => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const members = db.projectMembers.filter(m => m.project_id === projectId).map(m => {
    const user = db.users.find(u => u.id === m.user_id);
    return { id: user.id, name: user.name, email: user.email, global_role: user.role, project_role: m.role, joined_at: m.joined_at };
  });

  res.json({ ...project, members });
});

// PUT /api/projects/:projectId
app.put('/api/projects/:projectId', authenticate, [
  body('name').optional().trim().notEmpty(),
  body('status').optional().isIn(['active', 'completed', 'archived'])
], (req, res) => {
  if (handleValidation(req, res)) return;
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const project = db.projects.find(p => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  const isProjectAdmin = member?.role === 'admin' || req.user.role === 'admin';
  if (!isProjectAdmin) return res.status(403).json({ error: 'Project admin access required' });

  const { name, description, status } = req.body;
  if (name) project.name = name;
  if (description !== undefined) project.description = description;
  if (status) project.status = status;

  writeDb(db);
  res.json(project);
});

// DELETE /api/projects/:projectId
app.delete('/api/projects/:projectId', authenticate, (req, res) => {
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const project = db.projects.find(p => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const isOwner = project.owner_id === req.user.id || req.user.role === 'admin';
  if (!isOwner) return res.status(403).json({ error: 'Only project owner or admin can delete' });

  db.projects = db.projects.filter(p => p.id !== projectId);
  db.projectMembers = db.projectMembers.filter(m => m.project_id !== projectId);
  db.tasks = db.tasks.filter(t => t.project_id !== projectId);
  writeDb(db);

  res.json({ message: 'Project deleted' });
});

// POST /api/projects/:projectId/members
app.post('/api/projects/:projectId/members', authenticate, [
  body('user_id').isInt(),
  body('role').optional().isIn(['admin', 'member'])
], (req, res) => {
  if (handleValidation(req, res)) return;
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const project = db.projects.find(p => p.id === projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  const isProjectAdmin = member?.role === 'admin' || req.user.role === 'admin';
  if (!isProjectAdmin) return res.status(403).json({ error: 'Project admin access required' });

  const { user_id, role = 'member' } = req.body;
  const user = db.users.find(u => u.id === user_id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const existing = db.projectMembers.find(m => m.project_id === projectId && m.user_id === user_id);
  if (existing) return res.status(409).json({ error: 'User already a member' });

  db.projectMembers.push({
    project_id: projectId,
    user_id: user_id,
    role: role,
    joined_at: new Date().toISOString()
  });
  writeDb(db);

  res.status(201).json({ message: `${user.name} added to project` });
});

// DELETE /api/projects/:projectId/members/:userId
app.delete('/api/projects/:projectId/members/:userId', authenticate, (req, res) => {
  const projectId = parseInt(req.params.projectId);
  const userId = parseInt(req.params.userId);
  const db = readDb();

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  const isProjectAdmin = member?.role === 'admin' || req.user.role === 'admin';
  if (!isProjectAdmin) return res.status(403).json({ error: 'Project admin access required' });

  db.projectMembers = db.projectMembers.filter(m => !(m.project_id === projectId && m.user_id === userId));
  writeDb(db);

  res.json({ message: 'Member removed' });
});

// ═══════════════════════════════════════
// TASK ROUTES
// ═══════════════════════════════════════

// GET /api/projects/:projectId/tasks
app.get('/api/projects/:projectId/tasks', authenticate, (req, res) => {
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  if (!member && req.user.role !== 'admin') return res.status(403).json({ error: 'Access denied' });

  const { status, priority, assignee_id } = req.query;
  let tasks = db.tasks.filter(t => t.project_id === projectId);

  if (status) tasks = tasks.filter(t => t.status === status);
  if (priority) tasks = tasks.filter(t => t.priority === priority);
  if (assignee_id) tasks = tasks.filter(t => t.assignee_id === parseInt(assignee_id));

  tasks = tasks.map(t => {
    const assignee = t.assignee_id ? db.users.find(u => u.id === t.assignee_id) : null;
    const creator = db.users.find(u => u.id === t.creator_id);
    return {
      ...t,
      assignee_name: assignee?.name,
      assignee_email: assignee?.email,
      creator_name: creator?.name
    };
  });

  const priorityOrder = { urgent: 1, high: 2, medium: 3, low: 4 };
  tasks.sort((a, b) => {
    const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
    if (pDiff !== 0) return pDiff;
    if (a.due_date && b.due_date) return new Date(a.due_date) - new Date(b.due_date);
    return new Date(b.created_at) - new Date(a.created_at);
  });

  res.json(tasks);
});

// POST /api/projects/:projectId/tasks
app.post('/api/projects/:projectId/tasks', authenticate, [
  body('title').trim().notEmpty().withMessage('Task title is required'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('due_date').optional().isISO8601()
], (req, res) => {
  if (handleValidation(req, res)) return;
  const projectId = parseInt(req.params.projectId);
  const db = readDb();

  const member = db.projectMembers.find(m => m.project_id === projectId && m.user_id === req.user.id);
  if (!member && req.user.role !== 'admin') return res.status(403).json({ error: 'Access denied' });

  const { title, description, assignee_id, priority = 'medium', due_date } = req.body;

  if (assignee_id) {
    const isMember = db.projectMembers.find(m => m.project_id === projectId && m.user_id === assignee_id);
    if (!isMember) return res.status(400).json({ error: 'Assignee must be a project member' });
  }

  const task = {
    id: Date.now(),
    title,
    description: description || '',
    project_id: projectId,
    assignee_id: assignee_id || null,
    creator_id: req.user.id,
    status: 'todo',
    priority: priority,
    due_date: due_date || null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.tasks.push(task);
  writeDb(db);

  const assignee = task.assignee_id ? db.users.find(u => u.id === task.assignee_id) : null;
  const creator = db.users.find(u => u.id === task.creator_id);

  res.status(201).json({
    ...task,
    assignee_name: assignee?.name,
    creator_name: creator?.name
  });
});

// PUT /api/tasks/:taskId
app.put('/api/tasks/:taskId', authenticate, (req, res) => {
  const taskId = parseInt(req.params.taskId);
  const db = readDb();

  const task = db.tasks.find(t => t.id === taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const member = db.projectMembers.find(m => m.project_id === task.project_id && m.user_id === req.user.id);
  const isProjectAdmin = member?.role === 'admin' || req.user.role === 'admin';
  const isAssignee = task.assignee_id === req.user.id;
  const isCreator = task.creator_id === req.user.id;

  if (!isProjectAdmin && !isAssignee && !isCreator) {
    return res.status(403).json({ error: 'You can only update tasks assigned to or created by you' });
  }

  const { title, description, assignee_id, status, priority, due_date } = req.body;
  if (title) task.title = title;
  if (description !== undefined) task.description = description;
  if (assignee_id !== undefined) task.assignee_id = assignee_id;
  if (status) task.status = status;
  if (priority) task.priority = priority;
  if (due_date !== undefined) task.due_date = due_date;
  task.updated_at = new Date().toISOString();

  writeDb(db);

  const assignee = task.assignee_id ? db.users.find(u => u.id === task.assignee_id) : null;
  const creator = db.users.find(u => u.id === task.creator_id);

  res.json({
    ...task,
    assignee_name: assignee?.name,
    creator_name: creator?.name
  });
});

// DELETE /api/tasks/:taskId
app.delete('/api/tasks/:taskId', authenticate, (req, res) => {
  const taskId = parseInt(req.params.taskId);
  const db = readDb();

  const task = db.tasks.find(t => t.id === taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const member = db.projectMembers.find(m => m.project_id === task.project_id && m.user_id === req.user.id);
  const isProjectAdmin = member?.role === 'admin' || req.user.role === 'admin';
  const isCreator = task.creator_id === req.user.id;

  if (!isProjectAdmin && !isCreator) {
    return res.status(403).json({ error: 'Only task creator or project admin can delete' });
  }

  db.tasks = db.tasks.filter(t => t.id !== taskId);
  writeDb(db);

  res.json({ message: 'Task deleted' });
});

// ═══════════════════════════════════════
// HEALTH CHECK
// ═══════════════════════════════════════

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'TaskFlow API is running!' });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
app.listen(PORT, () => {
  console.log(`✓ TaskFlow running on http://localhost:${PORT}`);
});