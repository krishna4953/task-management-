"use strict";

const STORAGE_KEYS = {
  tasks: "daylight-task-board-v1",
  profile: "daylight-profile-v1",
  notifications: "daylight-notifications-v1",
  theme: "daylight-theme-v1"
};
const STATUSES = ["todo", "in-progress", "completed"];
const PRIORITIES = ["high", "medium", "low"];
const today = localDateKey(new Date());
const seedTasks = [
  { id: "welcome-1", title: "Plan the weekly team check-in", description: "Collect agenda items and share them with the team.", category: "Operations", dueDate: today, priority: "high", status: "todo" },
  { id: "welcome-2", title: "Review the new dashboard wireframes", description: "Leave feedback on the latest design iteration.", category: "Design", dueDate: today, priority: "medium", status: "in-progress" },
  { id: "welcome-3", title: "Share project update with stakeholders", description: "Summarize this week's progress and upcoming milestones.", category: "Marketing", dueDate: today, priority: "medium", status: "completed" },
  { id: "welcome-4", title: "Outline goals for next sprint", description: "", category: "Product", dueDate: localDateKey(new Date(Date.now() + 86400000)), priority: "low", status: "todo" }
].map((task) => ({ ...task, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));

const defaultProfile = { name: "Krish S.", email: "", role: "", team: "Personal workspace", avatar: "" };
let tasks = loadTasks();
let profile = loadProfile();
let notifications = loadNotifications();
let currentView = "dashboard";
let searchQuery = "";
let selectedStatus = "all";
let selectedPriority = "all";
let selectedCategory = "all";
let selectedSort = "due";
let pendingAvatar = "";
let confirmResolver = null;
let toastTimer = 0;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const taskDialog = $("#task-dialog");
const profileDialog = $("#profile-dialog");
const settingsDialog = $("#settings-dialog");
const confirmDialog = $("#confirm-dialog");

function localDateKey(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function createId() {
  return window.crypto && typeof window.crypto.randomUUID === "function"
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function safeRead(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.error(`Could not read ${key} from local storage:`, error);
    return null;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to local storage:`, error);
    showToast("Changes could not be saved in this browser.", "error");
    return false;
  }
}

function normalizeTask(value) {
  if (!value || typeof value !== "object" || typeof value.title !== "string" || !value.title.trim()) return null;
  const oldPriority = value.priority === "normal" ? "medium" : value.priority;
  const status = STATUSES.includes(value.status) ? value.status : value.done ? "completed" : "todo";
  const dueDate = validDate(value.dueDate) ? value.dueDate : validDate(value.due) ? value.due : today;
  const createdTime = typeof value.createdAt === "number"
    ? new Date(value.createdAt)
    : typeof value.created === "number"
      ? new Date(value.created)
      : new Date(value.createdAt || Date.now());
  const updatedTime = new Date(value.updatedAt || createdTime);
  return {
    id: typeof value.id === "string" && value.id ? value.id : createId(),
    title: value.title.trim().slice(0, 120),
    description: typeof value.description === "string" ? value.description.slice(0, 2000) : "",
    category: typeof value.category === "string" && value.category.trim() ? value.category.trim().slice(0, 60) : "General",
    dueDate,
    priority: PRIORITIES.includes(oldPriority) ? oldPriority : "medium",
    status,
    createdAt: Number.isNaN(createdTime.getTime()) ? new Date().toISOString() : createdTime.toISOString(),
    updatedAt: Number.isNaN(updatedTime.getTime()) ? new Date().toISOString() : updatedTime.toISOString()
  };
}

function loadTasks() {
  const saved = safeRead(STORAGE_KEYS.tasks);
  if (saved === null) return [...seedTasks];
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved task data must be a list.");
    return parsed.map(normalizeTask).filter(Boolean);
  } catch (error) {
    console.error("Could not load saved tasks:", error);
    return [...seedTasks];
  }
}

function loadProfile() {
  const saved = safeRead(STORAGE_KEYS.profile);
  if (saved === null) return { ...defaultProfile };
  try {
    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object") throw new Error("Saved profile data is invalid.");
    return {
      name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim().slice(0, 80) : defaultProfile.name,
      email: typeof parsed.email === "string" ? parsed.email.slice(0, 120) : "",
      role: typeof parsed.role === "string" ? parsed.role.slice(0, 80) : "",
      team: typeof parsed.team === "string" ? parsed.team.slice(0, 80) : defaultProfile.team,
      avatar: typeof parsed.avatar === "string" && parsed.avatar.startsWith("data:image/") ? parsed.avatar : ""
    };
  } catch (error) {
    console.error("Could not load saved profile:", error);
    return { ...defaultProfile };
  }
}

function loadNotifications() {
  const saved = safeRead(STORAGE_KEYS.notifications);
  if (saved === null) return [];
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved notification data must be a list.");
    return parsed.filter((item) =>
      item && typeof item.id === "string" && typeof item.message === "string" &&
      typeof item.createdAt === "string" && typeof item.read === "boolean"
    ).slice(0, 100);
  } catch (error) {
    console.error("Could not load saved notifications:", error);
    return [];
  }
}

function showToast(message, type = "success") {
  const region = $("#toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " error" : ""}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.textContent = message;
  region.append(toast);
  window.setTimeout(() => toast.remove(), 3600);
}

function addNotification(message) {
  notifications.unshift({ id: createId(), message, createdAt: new Date().toISOString(), read: false });
  notifications = notifications.slice(0, 100);
  safeWrite(STORAGE_KEYS.notifications, notifications);
  renderNotifications();
}

function announce(message) {
  addNotification(message);
  showToast(message);
}

function saveTasks(nextTasks = tasks) {
  return safeWrite(STORAGE_KEYS.tasks, nextTasks);
}

function saveProfile(nextProfile = profile) {
  return safeWrite(STORAGE_KEYS.profile, nextProfile);
}

function formatDate(value, options = { month: "short", day: "numeric" }) {
  if (!validDate(value)) return "No date";
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, options);
}

function isOverdue(task) {
  return task.status !== "completed" && task.dueDate < today;
}

function statusName(status) {
  return ({ todo: "To Do", "in-progress": "In Progress", completed: "Completed" })[status] || "To Do";
}

function priorityName(priority) {
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function avatarInitials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "U";
}

function renderProfile() {
  const name = profile.name || defaultProfile.name;
  $("#profile-name").textContent = name;
  $("#profile-role").textContent = [profile.role, profile.team].filter(Boolean).join(" · ") || "Personal workspace";
  $("#profile-initials").textContent = avatarInitials(name);
  const image = $("#profile-image");
  if (profile.avatar) {
    image.src = profile.avatar;
    image.hidden = false;
  } else {
    image.removeAttribute("src");
    image.hidden = true;
  }
  $("#profile-initials").hidden = Boolean(profile.avatar);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  $("#greeting").textContent = `${greeting}, ${name.split(/\s+/)[0]}`;
}

function renderDashboard() {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.status === "completed").length;
  const pending = tasks.filter((task) => task.status !== "completed").length;
  const overdue = tasks.filter(isOverdue).length;
  const openToday = tasks.filter((task) => task.dueDate === today && task.status !== "completed");
  const percentage = total ? Math.round((completed / total) * 100) : 0;
  $("#total-stat").textContent = total;
  $("#pending-stat").textContent = pending;
  $("#completed-stat").textContent = completed;
  $("#overdue-stat").textContent = overdue;
  $("#completion-percent").textContent = `${percentage}%`;
  $("#completion-copy").textContent = total
    ? `${completed} of ${total} tasks completed`
    : "Add a task to start tracking your progress";
  $("#progress-fill").style.width = `${percentage}%`;
  $(".progress-track").setAttribute("aria-valuenow", percentage);
  $("#nav-task-count").textContent = pending;

  const todaysTasks = openToday
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt))
    .slice(0, 5);
  const target = $("#dashboard-today");
  if (!todaysTasks.length) {
    target.innerHTML = `<div class="empty-state"><div class="empty-icon" aria-hidden="true">✓</div><strong>Nothing due today</strong><p>Enjoy the breathing room or add a new task.</p></div>`;
  } else {
    target.innerHTML = todaysTasks.map((task) => `
      <div class="dashboard-task">
        <button class="task-check" data-action="toggle-complete" data-id="${escapeHtml(task.id)}" aria-label="Complete ${escapeHtml(task.title)}">✓</button>
        <span class="dashboard-task-title" title="${escapeHtml(task.title)}">${escapeHtml(task.title)}</span>
        <span class="dashboard-task-date">${escapeHtml(statusName(task.status))}</span>
      </div>`).join("");
  }
  $("#dashboard-upcoming-count").textContent = `${openToday.length} open`;
}

function syncCategoryFilter() {
  const select = $("#category-filter");
  const categories = [...new Set(tasks.map((task) => task.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  if (selectedCategory !== "all" && !categories.includes(selectedCategory)) selectedCategory = "all";
  select.innerHTML = `<option value="all">All categories</option>${categories.map((category) =>
    `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
  ).join("")}`;
  select.value = selectedCategory;
}

function getVisibleTasks() {
  let visible = [...tasks];
  if (currentView === "daily") visible = visible.filter((task) => task.dueDate === today);
  if (searchQuery) {
    visible = visible.filter((task) =>
      `${task.title} ${task.description}`.toLocaleLowerCase().includes(searchQuery)
    );
  }
  if (selectedStatus === "pending") visible = visible.filter((task) => task.status !== "completed");
  else if (selectedStatus === "overdue") visible = visible.filter(isOverdue);
  else if (selectedStatus !== "all") visible = visible.filter((task) => task.status === selectedStatus);
  if (selectedPriority !== "all") visible = visible.filter((task) => task.priority === selectedPriority);
  if (selectedCategory !== "all") visible = visible.filter((task) => task.category === selectedCategory);

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  visible.sort((a, b) => {
    if (selectedSort === "priority") return priorityOrder[a.priority] - priorityOrder[b.priority] || a.dueDate.localeCompare(b.dueDate);
    if (selectedSort === "recent") return b.createdAt.localeCompare(a.createdAt);
    return a.dueDate.localeCompare(b.dueDate) || b.createdAt.localeCompare(a.createdAt);
  });
  return visible;
}

function renderTaskRow(task) {
  const dueText = formatDate(task.dueDate);
  return `
    <div class="task-row" data-task-row="${escapeHtml(task.id)}">
      <button class="task-check${task.status === "completed" ? " is-complete" : ""}" data-action="toggle-complete" data-id="${escapeHtml(task.id)}" aria-label="${task.status === "completed" ? "Reopen" : "Complete"} ${escapeHtml(task.title)}" title="${task.status === "completed" ? "Reopen task" : "Complete task"}">✓</button>
      <div class="task-main"><div class="task-title${task.status === "completed" ? " is-complete" : ""}">${escapeHtml(task.title)}</div><div class="task-description">${escapeHtml(task.description || "No description")}</div></div>
      <span class="category-cell"><span class="category-chip">${escapeHtml(task.category)}</span></span>
      <span class="priority-cell"><span class="priority-chip priority-${escapeHtml(task.priority)}">${escapeHtml(priorityName(task.priority))}</span></span>
      <span class="due-cell due-date${isOverdue(task) ? " overdue" : ""}">${isOverdue(task) ? "Overdue · " : ""}${escapeHtml(dueText)}</span>
      <div class="row-actions">
        <select class="row-status status-cell" data-action="change-status" data-id="${escapeHtml(task.id)}" aria-label="Change status for ${escapeHtml(task.title)}">
          ${STATUSES.map((status) => `<option value="${status}"${task.status === status ? " selected" : ""}>${statusName(status)}</option>`).join("")}
        </select>
        <button class="small-icon-button" data-action="edit" data-id="${escapeHtml(task.id)}" aria-label="Edit ${escapeHtml(task.title)}" title="Edit task">✎</button>
        <button class="small-icon-button delete" data-action="delete" data-id="${escapeHtml(task.id)}" aria-label="Delete ${escapeHtml(task.title)}" title="Delete task">×</button>
      </div>
    </div>`;
}

function renderTasks() {
  const heading = currentView === "daily" ? "Today's tasks" : "All tasks";
  $("#tasks-heading").textContent = heading;
  $("#tasks-subheading").textContent = currentView === "daily"
    ? `Tasks due ${formatDate(today, { weekday: "long", month: "long", day: "numeric" })}.`
    : "Search, filter, and manage everything on your list.";
  $("#search-tasks").value = searchQuery;
  $("#status-filter").value = selectedStatus;
  $("#priority-filter").value = selectedPriority;
  $("#sort-tasks").value = selectedSort;
  syncCategoryFilter();
  const visible = getVisibleTasks();
  const list = $("#task-list");
  if (!visible.length) {
    const hasFilters = searchQuery || selectedStatus !== "all" || selectedPriority !== "all" ||
      selectedCategory !== "all" || currentView === "daily";
    list.innerHTML = `<div class="empty-state"><div class="empty-icon" aria-hidden="true">⌕</div><strong>${hasFilters ? "No matching tasks" : "No tasks yet"}</strong><p>${hasFilters ? "Try changing or clearing your filters." : "Create a task to get your day moving."}</p></div>`;
    return;
  }
  list.innerHTML = visible.map(renderTaskRow).join("");
}

function renderBoard() {
  const visible = getVisibleTasks();
  for (const status of STATUSES) {
    const cards = visible.filter((task) => task.status === status);
    const column = $(`[data-column="${status}"]`);
    $(`[data-column-count="${status}"]`).textContent = cards.length;
    const container = $(`[data-column-cards="${status}"]`);
    container.innerHTML = cards.length ? cards.map((task) => `
      <article class="board-card" draggable="true" data-task-card="${escapeHtml(task.id)}">
        <h3 class="board-card-title">${escapeHtml(task.title)}</h3>
        ${task.description ? `<p class="board-card-description">${escapeHtml(task.description)}</p>` : ""}
        <div class="board-card-meta">
          <span class="category-chip">${escapeHtml(task.category)}</span>
          <span class="priority-chip priority-${escapeHtml(task.priority)}">${escapeHtml(priorityName(task.priority))}</span>
          <span class="due-date${isOverdue(task) ? " overdue" : ""}">${isOverdue(task) ? "Overdue · " : ""}${escapeHtml(formatDate(task.dueDate))}</span>
        </div>
        <div class="board-card-footer">
          <select class="row-status" data-action="change-status" data-id="${escapeHtml(task.id)}" aria-label="Change status for ${escapeHtml(task.title)}">
            ${STATUSES.map((item) => `<option value="${item}"${item === task.status ? " selected" : ""}>${statusName(item)}</option>`).join("")}
          </select>
          <div class="board-card-actions">
            <button class="small-icon-button" data-action="edit" data-id="${escapeHtml(task.id)}" aria-label="Edit ${escapeHtml(task.title)}" title="Edit task">✎</button>
            <button class="small-icon-button delete" data-action="delete" data-id="${escapeHtml(task.id)}" aria-label="Delete ${escapeHtml(task.title)}" title="Delete task">×</button>
          </div>
        </div>
      </article>`).join("") : `<div class="drop-hint">Drop a task here</div>`;
    column.dataset.visibleCount = String(cards.length);
  }
}

function renderNotifications() {
  const unread = notifications.filter((item) => !item.read).length;
  const badge = $("#notification-count");
  badge.textContent = unread > 9 ? "9+" : String(unread);
  badge.hidden = unread === 0;
  const list = $("#notification-list");
  if (!notifications.length) {
    list.innerHTML = `<div class="empty-state"><strong>You're all caught up</strong><p>Task updates will show up here.</p></div>`;
  } else {
    list.innerHTML = notifications.map((item) => `
      <div class="notification-item${item.read ? "" : " unread"}" data-notification-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="${item.read ? "Read" : "Unread"} notification: ${escapeHtml(item.message)}">
        <div class="notification-message">${escapeHtml(item.message)}</div>
        <div class="notification-time">${escapeHtml(new Date(item.createdAt).toLocaleString())}</div>
      </div>`).join("");
  }
}

function renderAll() {
  renderDashboard();
  renderTasks();
  renderBoard();
  renderNotifications();
  const isDashboard = currentView === "dashboard";
  const isBoard = currentView === "board";
  $("#dashboard-view").hidden = !isDashboard;
  $("#tasks-view").hidden = isDashboard || isBoard;
  $("#board-view").hidden = !isBoard;
  $$(".nav-item[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === currentView));
  $("#app-shell").classList.add("app-ready");
}

function setView(view) {
  currentView = view;
  renderAll();
  if (view === "tasks" || view === "daily") $("#search-tasks").focus({ preventScroll: true });
}

function setTaskStatus(id, status) {
  const task = tasks.find((item) => item.id === id);
  if (!task || !STATUSES.includes(status) || task.status === status) return;
  const updatedTask = { ...task, status, updatedAt: new Date().toISOString() };
  const nextTasks = tasks.map((item) => item.id === id ? updatedTask : item);
  if (!saveTasks(nextTasks)) {
    renderAll();
    return;
  }
  tasks = nextTasks;
  announce(`"${task.title}" moved to ${statusName(status)}.`);
  renderAll();
}

function openTaskDialog(task = null) {
  const form = $("#task-form");
  form.reset();
  $("#task-id").value = task ? task.id : "";
  $("#task-dialog-title").textContent = task ? "Edit task" : "Create a task";
  $("#save-task-button").textContent = task ? "Save changes" : "Create task";
  $("#task-title").value = task ? task.title : "";
  $("#task-description").value = task ? task.description : "";
  $("#task-category").value = task ? task.category : "General";
  $("#task-due").value = task ? task.dueDate : today;
  $("#task-priority").value = task ? task.priority : "medium";
  $("#task-status").value = task ? task.status : "todo";
  taskDialog.showModal();
  $("#task-title").focus();
}

function requestConfirmation(title, message, confirmLabel = "Confirm") {
  $("#confirm-title").textContent = title;
  $("#confirm-message").textContent = message;
  $("#confirm-action").textContent = confirmLabel;
  confirmDialog.showModal();
  return new Promise((resolve) => { confirmResolver = resolve; });
}

async function deleteTask(id) {
  const task = tasks.find((item) => item.id === id);
  if (!task) return;
  const confirmed = await requestConfirmation("Delete task?", `“${task.title}” will be permanently removed.`, "Delete task");
  if (!confirmed) return;
  const nextTasks = tasks.filter((item) => item.id !== id);
  if (!saveTasks(nextTasks)) return;
  tasks = nextTasks;
  announce(`Deleted "${task.title}".`);
  renderAll();
}

function handleTaskAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  const task = tasks.find((item) => item.id === id);
  if (!task) return;
  if (action === "toggle-complete") {
    setTaskStatus(id, task.status === "completed" ? "todo" : "completed");
  } else if (action === "edit") {
    openTaskDialog(task);
  } else if (action === "delete") {
    deleteTask(id);
  }
}

function renderProfilePreview(avatar) {
  const preview = $("#profile-preview");
  preview.replaceChildren();
  if (avatar) {
    const image = document.createElement("img");
    image.src = avatar;
    image.alt = "Profile image preview";
    preview.append(image);
  } else {
    const initials = document.createElement("span");
    initials.textContent = avatarInitials($("#profile-name-input").value || profile.name);
    preview.append(initials);
  }
}

function openProfileDialog() {
  $("#profile-form").reset();
  $("#profile-name-input").value = profile.name;
  $("#profile-email-input").value = profile.email;
  $("#profile-role-input").value = profile.role;
  $("#profile-team-input").value = profile.team;
  pendingAvatar = profile.avatar;
  renderProfilePreview(pendingAvatar);
  profileDialog.showModal();
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportCSV() {
  const headers = ["id", "title", "description", "category", "dueDate", "priority", "status", "createdAt", "updatedAt"];
  const rows = [headers, ...tasks.map((task) => headers.map((header) => task[header] ?? ""))];
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `daylight-tasks-${today}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  announce(`Exported ${tasks.length} task${tasks.length === 1 ? "" : "s"} to CSV.`);
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("The CSV has an unfinished quoted field.");
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function importCSVFile(file) {
  const reader = new FileReader();
  reader.onerror = () => showToast("The selected CSV file could not be read.", "error");
  reader.onload = () => {
    try {
      const rows = parseCSV(String(reader.result || "").replace(/^\uFEFF/, ""));
      if (rows.length < 2) throw new Error("The CSV contains no task rows.");
      const headers = rows[0].map((header) => header.trim());
      const required = ["title", "description", "category", "dueDate", "priority", "status"];
      const indexes = Object.fromEntries(headers.map((header, index) => [header, index]));
      if (required.some((header) => indexes[header] === undefined)) {
        throw new Error(`CSV headers must include: ${required.join(", ")}.`);
      }
      const seenIds = new Set(tasks.map((task) => task.id));
      const imported = rows.slice(1).map((cells, rowIndex) => {
        if (cells.length !== headers.length) throw new Error(`Row ${rowIndex + 2} has the wrong number of columns.`);
        const get = (header) => cells[indexes[header]] ?? "";
        const title = get("title").trim();
        const dueDate = get("dueDate").trim();
        const priority = get("priority").trim().toLowerCase();
        const status = get("status").trim().toLowerCase();
        const category = get("category").trim();
        if (!title) throw new Error(`Row ${rowIndex + 2} is missing a title.`);
        if (title.length > 120) throw new Error(`Row ${rowIndex + 2} has a title over 120 characters.`);
        if (!validDate(dueDate)) throw new Error(`Row ${rowIndex + 2} has an invalid due date.`);
        if (!PRIORITIES.includes(priority)) throw new Error(`Row ${rowIndex + 2} has an invalid priority.`);
        if (!STATUSES.includes(status)) throw new Error(`Row ${rowIndex + 2} has an invalid status.`);
        const normalized = normalizeTask({
          id: get("id").trim() || createId(),
          title,
          description: get("description"),
          category: category || "General",
          dueDate,
          priority,
          status,
          createdAt: get("createdAt").trim() || new Date().toISOString(),
          updatedAt: get("updatedAt").trim() || new Date().toISOString()
        });
        if (!normalized) throw new Error(`Row ${rowIndex + 2} could not be imported.`);
        if (seenIds.has(normalized.id)) normalized.id = createId();
        seenIds.add(normalized.id);
        return normalized;
      });
      const nextTasks = [...imported, ...tasks];
      if (!saveTasks(nextTasks)) return;
      tasks = nextTasks;
      announce(`Imported ${imported.length} task${imported.length === 1 ? "" : "s"} from CSV.`);
      renderAll();
    } catch (error) {
      showToast(error.message || "The CSV file is invalid. No tasks were imported.", "error");
    } finally {
      $("#import-file").value = "";
    }
  };
  reader.readAsText(file);
}

function setTheme(theme, persist = true) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = nextTheme;
  $("#theme-toggle").textContent = nextTheme === "dark" ? "Switch to light" : "Switch to dark";
  $("#theme-button").textContent = nextTheme === "dark" ? "☀" : "◐";
  $("#theme-button").setAttribute("aria-label", `Switch to ${nextTheme === "dark" ? "light" : "dark"} theme`);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEYS.theme, nextTheme);
    } catch (error) {
      console.error("Could not save theme to local storage:", error);
      showToast("Your theme preference could not be saved.", "error");
    }
  }
}

function clearFilters() {
  searchQuery = "";
  selectedStatus = "all";
  selectedPriority = "all";
  selectedCategory = "all";
  selectedSort = "due";
  renderTasks();
  renderBoard();
}

function init() {
  const storedTheme = safeRead(STORAGE_KEYS.theme);
  setTheme(storedTheme === "dark" ? "dark" : "light", false);
  renderProfile();
  $("#date-label").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric", year: "numeric"
  });
  renderAll();

  $$(".nav-item[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.view === "settings") {
        settingsDialog.showModal();
        return;
      }
      setView(button.dataset.view);
    });
    $("#brand-home").addEventListener("click", (event) => {
      event.preventDefault();
      setView("dashboard");
    });
    $$("[data-go-view]").forEach((button) => {
      button.addEventListener("click", () => setView(button.dataset.goView));
    });
  });
  $("#add-task-button").addEventListener("click", () => openTaskDialog());
  $("#task-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") || "").trim();
    const dueDate = String(form.get("dueDate") || "");
    if (!title) {
      showToast("Enter a task title before saving.", "error");
      $("#task-title").focus();
      return;
    }
    if (!validDate(dueDate)) {
      showToast("Choose a valid due date.", "error");
      $("#task-due").focus();
      return;
    }
    const id = String(form.get("id") || "");
    const existing = tasks.find((task) => task.id === id);
    const data = normalizeTask({
      id: existing ? existing.id : createId(),
      title,
      description: String(form.get("description") || "").trim(),
      category: String(form.get("category") || "").trim() || "General",
      dueDate,
      priority: String(form.get("priority") || "medium"),
      status: String(form.get("status") || "todo"),
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    if (existing) {
      const nextTasks = tasks.map((task) => task.id === id ? data : task);
      if (!saveTasks(nextTasks)) return;
      tasks = nextTasks;
      announce(`Updated "${data.title}".`);
    } else {
      const nextTasks = [data, ...tasks];
      if (!saveTasks(nextTasks)) return;
      tasks = nextTasks;
      announce(`Created "${data.title}".`);
    }
    taskDialog.close();
    renderAll();
  });

  $("#task-list").addEventListener("click", handleTaskAction);
  $("#dashboard-today").addEventListener("click", handleTaskAction);
  $("#kanban-board").addEventListener("click", handleTaskAction);
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches('[data-action="change-status"]')) {
      setTaskStatus(target.dataset.id, target.value);
    }
  });

  $("#search-tasks").addEventListener("input", (event) => {
    searchQuery = event.currentTarget.value.trim().toLocaleLowerCase();
    renderTasks();
    renderBoard();
  });
  $("#status-filter").addEventListener("change", (event) => { selectedStatus = event.currentTarget.value; renderTasks(); renderBoard(); });
  $("#priority-filter").addEventListener("change", (event) => { selectedPriority = event.currentTarget.value; renderTasks(); renderBoard(); });
  $("#category-filter").addEventListener("change", (event) => { selectedCategory = event.currentTarget.value; renderTasks(); renderBoard(); });
  $("#sort-tasks").addEventListener("change", (event) => { selectedSort = event.currentTarget.value; renderTasks(); renderBoard(); });
  $("#clear-filters").addEventListener("click", clearFilters);
  $("#dashboard-stats").addEventListener("click", (event) => {
    const card = event.target.closest("[data-dashboard-filter]");
    if (!card) return;
    currentView = "tasks";
    selectedStatus = card.dataset.dashboardFilter;
    renderAll();
  });

  $("#kanban-board").addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-task-card]");
    if (!card) return;
    event.dataTransfer.setData("text/plain", card.dataset.taskCard);
    event.dataTransfer.effectAllowed = "move";
    card.classList.add("dragging");
  });
  $("#kanban-board").addEventListener("dragend", (event) => {
    event.target.closest("[data-task-card]")?.classList.remove("dragging");
    $$(".kanban-column").forEach((column) => column.classList.remove("drag-over"));
  });
  $("#kanban-board").addEventListener("dragover", (event) => {
    const column = event.target.closest("[data-drop-status]");
    if (!column) return;
    event.preventDefault();
    column.classList.add("drag-over");
  });
  $("#kanban-board").addEventListener("dragleave", (event) => {
    const column = event.target.closest("[data-drop-status]");
    if (column && !column.contains(event.relatedTarget)) column.classList.remove("drag-over");
  });
  $("#kanban-board").addEventListener("drop", (event) => {
    const column = event.target.closest("[data-drop-status]");
    if (!column) return;
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain");
    column.classList.remove("drag-over");
    setTaskStatus(id, column.dataset.dropStatus);
  });

  $("#profile-button").addEventListener("click", openProfileDialog);
  $("#profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim();
    if (!name) {
      showToast("Enter your name before saving your profile.", "error");
      $("#profile-name-input").focus();
      return;
    }
    if (email && !$("#profile-email-input").validity.valid) {
      showToast("Enter a valid email address.", "error");
      $("#profile-email-input").focus();
      return;
    }
    const nextProfile = {
      name: name.slice(0, 80),
      email: email.slice(0, 120),
      role: String(form.get("role") || "").trim().slice(0, 80),
      team: String(form.get("team") || "").trim().slice(0, 80),
      avatar: pendingAvatar
    };
    if (!saveProfile(nextProfile)) return;
    profile = nextProfile;
    renderProfile();
    profileDialog.close();
    announce("Profile updated.");
  });
  $("#profile-image-input").addEventListener("change", (event) => {
    const file = event.currentTarget.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file for your profile photo.", "error");
      event.currentTarget.value = "";
      return;
    }
    if (file.size > 1024 * 1024) {
      showToast("Choose an image smaller than 1 MB.", "error");
      event.currentTarget.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showToast("The profile image could not be read.", "error");
    reader.onload = () => {
      pendingAvatar = String(reader.result);
      renderProfilePreview(pendingAvatar);
    };
    reader.readAsDataURL(file);
  });
  $("#profile-name-input").addEventListener("input", () => renderProfilePreview(pendingAvatar));

  $("#notification-button").addEventListener("click", () => {
    const panel = $("#notification-panel");
    panel.hidden = !panel.hidden;
    $("#notification-button").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) renderNotifications();
  });
  $("#mark-all-read").addEventListener("click", () => {
    notifications = notifications.map((item) => ({ ...item, read: true }));
    safeWrite(STORAGE_KEYS.notifications, notifications);
    renderNotifications();
    showToast("All notifications marked as read.");
  });
  $("#notification-list").addEventListener("click", (event) => {
    const item = event.target.closest("[data-notification-id]");
    if (!item) return;
    notifications = notifications.map((notification) =>
      notification.id === item.dataset.notificationId ? { ...notification, read: true } : notification
    );
    safeWrite(STORAGE_KEYS.notifications, notifications);
    renderNotifications();
  });
  $("#notification-list").addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      const item = event.target.closest("[data-notification-id]");
      if (item) item.click();
    }
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".notification-wrap")) {
      $("#notification-panel").hidden = true;
      $("#notification-button").setAttribute("aria-expanded", "false");
    }
  });

  const toggleTheme = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  $("#theme-button").addEventListener("click", toggleTheme);
  $("#theme-toggle").addEventListener("click", toggleTheme);
  $("#export-csv").addEventListener("click", exportCSV);
  $("#import-csv").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", (event) => {
    const file = event.currentTarget.files[0];
    if (file) importCSVFile(file);
  });
  $("#clear-tasks").addEventListener("click", async () => {
    if (!tasks.length) {
      showToast("There are no tasks to clear.");
      return;
    }
    const confirmed = await requestConfirmation("Clear all tasks?", "This permanently removes every task from this browser.", "Clear all");
    if (!confirmed) return;
    const count = tasks.length;
    if (!saveTasks([])) return;
    tasks = [];
    settingsDialog.close();
    announce(`Cleared ${count} task${count === 1 ? "" : "s"}.`);
    renderAll();
  });

  $("#confirm-action").addEventListener("click", () => {
    const resolve = confirmResolver;
    confirmResolver = null;
    confirmDialog.close();
    if (resolve) resolve(true);
  });
  $("#confirm-cancel").addEventListener("click", () => confirmDialog.close());
  confirmDialog.addEventListener("close", () => {
    if (confirmResolver) {
      const resolve = confirmResolver;
      confirmResolver = null;
      resolve(false);
    }
  });

  $$("[data-dialog-close]").forEach((button) => {
    button.addEventListener("click", () => document.getElementById(button.dataset.dialogClose).close());
  });
  [taskDialog, profileDialog, settingsDialog, confirmDialog].forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog && dialog !== confirmDialog) dialog.close();
    });
  });

}

init();
