// SPDX-License-Identifier: AGPL-3.0-only
import type { TodoistRequest } from "./api";
import type { TodoistConfig } from "./config";

const need = (value: string | undefined, name: string, operation: string): string => {
  const trimmed = value?.trim();
  if (!trimmed) throw new Error(`Todoist ${operation} needs "${name}"`);
  return trimmed;
};

/** An ID goes in a path. It is encoded so it cannot change the path. */
const id = (value: string | undefined, name: string, operation: string): string =>
  encodeURIComponent(need(value, name, operation));

const optionalString = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** The Todoist API request for one operation, without the network. */
export function buildRequest(config: TodoistConfig): TodoistRequest {
  const op = `${config.resource}.${config.operation}`;

  switch (op) {
    case "task.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const projectId = optionalString(config.projectId);
      const sectionId = optionalString(config.sectionId);
      const parentId = optionalString(config.parentId);
      const label = optionalString(config.label);
      const cursor = optionalString(config.cursor);
      if (projectId !== undefined) query.project_id = projectId;
      if (sectionId !== undefined) query.section_id = sectionId;
      if (parentId !== undefined) query.parent_id = parentId;
      if (label !== undefined) query.label = label;
      if (config.ids?.length) query.ids = config.ids.join(",");
      if (cursor !== undefined) query.cursor = cursor;
      if (config.limit !== undefined) query.limit = config.limit;
      return { method: "GET", path: "/api/v1/tasks", query };
    }
    case "task.get":
      return { method: "GET", path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}` };
    case "task.create": {
      const body: Record<string, unknown> = {
        content: need(config.content, "content", op),
      };
      const description = optionalString(config.description);
      const projectId = optionalString(config.projectId);
      const sectionId = optionalString(config.sectionId);
      const parentId = optionalString(config.parentId);
      const dueString = optionalString(config.dueString);
      const dueDate = optionalString(config.dueDate);
      const dueDatetime = optionalString(config.dueDatetime);
      const dueLang = optionalString(config.dueLang);
      const deadlineDate = optionalString(config.deadlineDate);
      const assigneeId = optionalString(config.assigneeId);
      if (description !== undefined) body.description = description;
      if (projectId !== undefined) body.project_id = projectId;
      if (sectionId !== undefined) body.section_id = sectionId;
      if (parentId !== undefined) body.parent_id = parentId;
      if (config.labels !== undefined) body.labels = config.labels;
      if (config.priority !== undefined) body.priority = config.priority;
      if (dueString !== undefined) body.due_string = dueString;
      if (dueDate !== undefined) body.due_date = dueDate;
      if (dueDatetime !== undefined) body.due_datetime = dueDatetime;
      if (dueLang !== undefined) body.due_lang = dueLang;
      if (config.duration !== undefined) body.duration = config.duration;
      if (config.durationUnit !== undefined) body.duration_unit = config.durationUnit;
      if (deadlineDate !== undefined) body.deadline_date = deadlineDate;
      if (assigneeId !== undefined) body.assignee_id = assigneeId;
      return { method: "POST", path: "/api/v1/tasks", body };
    }
    case "task.update": {
      const body: Record<string, unknown> = {};
      const content = optionalString(config.content);
      const description = optionalString(config.description);
      const dueString = optionalString(config.dueString);
      const dueDate = optionalString(config.dueDate);
      const dueDatetime = optionalString(config.dueDatetime);
      const dueLang = optionalString(config.dueLang);
      const deadlineDate = optionalString(config.deadlineDate);
      const assigneeId = optionalString(config.assigneeId);
      if (content !== undefined) body.content = content;
      if (description !== undefined) body.description = description;
      if (config.labels !== undefined) body.labels = config.labels;
      if (config.priority !== undefined) body.priority = config.priority;
      if (dueString !== undefined) body.due_string = dueString;
      if (dueDate !== undefined) body.due_date = dueDate;
      if (dueDatetime !== undefined) body.due_datetime = dueDatetime;
      if (dueLang !== undefined) body.due_lang = dueLang;
      if (config.duration !== undefined) body.duration = config.duration;
      if (config.durationUnit !== undefined) body.duration_unit = config.durationUnit;
      if (deadlineDate !== undefined) body.deadline_date = deadlineDate;
      if (assigneeId !== undefined) body.assignee_id = assigneeId;
      return {
        method: "POST",
        path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}`,
        body,
      };
    }
    case "task.close":
      return {
        method: "POST",
        path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}/close`,
      };
    case "task.reopen":
      return {
        method: "POST",
        path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}/reopen`,
      };
    case "task.move": {
      const body: Record<string, unknown> = {};
      const projectId = optionalString(config.projectId);
      const sectionId = optionalString(config.sectionId);
      const parentId = optionalString(config.parentId);
      if (projectId !== undefined) body.project_id = projectId;
      else if (sectionId !== undefined) body.section_id = sectionId;
      else if (parentId !== undefined) body.parent_id = parentId;
      return {
        method: "POST",
        path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}/move`,
        body,
      };
    }
    case "task.delete":
      return { method: "DELETE", path: `/api/v1/tasks/${id(config.taskId, "taskId", op)}` };

    case "project.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const cursor = optionalString(config.cursor);
      if (cursor !== undefined) query.cursor = cursor;
      if (config.limit !== undefined) query.limit = config.limit;
      return { method: "GET", path: "/api/v1/projects", query };
    }
    case "project.get":
      return { method: "GET", path: `/api/v1/projects/${id(config.projectId, "projectId", op)}` };
    case "project.create": {
      const body: Record<string, unknown> = { name: need(config.name, "name", op) };
      const description = optionalString(config.description);
      const color = optionalString(config.color);
      const viewStyle = optionalString(config.viewStyle);
      const parentId = optionalString(config.parentId);
      if (description !== undefined) body.description = description;
      if (color !== undefined) body.color = color;
      if (config.isFavorite !== undefined) body.is_favorite = config.isFavorite;
      if (viewStyle !== undefined) body.view_style = viewStyle;
      if (parentId !== undefined) body.parent_id = parentId;
      return { method: "POST", path: "/api/v1/projects", body };
    }
    case "project.update": {
      const body: Record<string, unknown> = {};
      const name = optionalString(config.name);
      const description = optionalString(config.description);
      const color = optionalString(config.color);
      const viewStyle = optionalString(config.viewStyle);
      if (name !== undefined) body.name = name;
      if (description !== undefined) body.description = description;
      if (color !== undefined) body.color = color;
      if (config.isFavorite !== undefined) body.is_favorite = config.isFavorite;
      if (viewStyle !== undefined) body.view_style = viewStyle;
      return {
        method: "POST",
        path: `/api/v1/projects/${id(config.projectId, "projectId", op)}`,
        body,
      };
    }
    case "project.delete":
      return {
        method: "DELETE",
        path: `/api/v1/projects/${id(config.projectId, "projectId", op)}`,
      };

    case "section.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const projectId = optionalString(config.projectId);
      const cursor = optionalString(config.cursor);
      if (projectId !== undefined) query.project_id = projectId;
      if (cursor !== undefined) query.cursor = cursor;
      if (config.limit !== undefined) query.limit = config.limit;
      return { method: "GET", path: "/api/v1/sections", query };
    }
    case "section.get":
      return { method: "GET", path: `/api/v1/sections/${id(config.sectionId, "sectionId", op)}` };
    case "section.create": {
      const body: Record<string, unknown> = {
        name: need(config.name, "name", op),
        project_id: need(config.projectId, "projectId", op),
      };
      const description = optionalString(config.description);
      if (config.order !== undefined) body.order = config.order;
      if (description !== undefined) body.description = description;
      return { method: "POST", path: "/api/v1/sections", body };
    }
    case "section.update": {
      const body: Record<string, unknown> = {};
      const name = optionalString(config.name);
      const description = optionalString(config.description);
      if (name !== undefined) body.name = name;
      if (config.sectionOrder !== undefined) body.section_order = config.sectionOrder;
      else if (config.order !== undefined) body.section_order = config.order;
      if (config.isCollapsed !== undefined) body.is_collapsed = config.isCollapsed;
      if (description !== undefined) body.description = description;
      return {
        method: "POST",
        path: `/api/v1/sections/${id(config.sectionId, "sectionId", op)}`,
        body,
      };
    }
    case "section.delete":
      return {
        method: "DELETE",
        path: `/api/v1/sections/${id(config.sectionId, "sectionId", op)}`,
      };

    case "comment.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const taskId = optionalString(config.taskId);
      const projectId = optionalString(config.projectId);
      const cursor = optionalString(config.cursor);
      if (taskId !== undefined) query.task_id = taskId;
      if (projectId !== undefined) query.project_id = projectId;
      if (cursor !== undefined) query.cursor = cursor;
      if (config.limit !== undefined) query.limit = config.limit;
      return { method: "GET", path: "/api/v1/comments", query };
    }
    case "comment.get":
      return { method: "GET", path: `/api/v1/comments/${id(config.commentId, "commentId", op)}` };
    case "comment.create": {
      const body: Record<string, unknown> = {
        content: need(config.content, "content", op),
      };
      const taskId = optionalString(config.taskId);
      const projectId = optionalString(config.projectId);
      if (taskId !== undefined) body.task_id = taskId;
      if (projectId !== undefined) body.project_id = projectId;
      return { method: "POST", path: "/api/v1/comments", body };
    }
    case "comment.update":
      return {
        method: "POST",
        path: `/api/v1/comments/${id(config.commentId, "commentId", op)}`,
        body: { content: need(config.content, "content", op) },
      };
    case "comment.delete":
      return {
        method: "DELETE",
        path: `/api/v1/comments/${id(config.commentId, "commentId", op)}`,
      };

    case "label.getMany": {
      const query: Record<string, string | number | boolean | undefined> = {};
      const cursor = optionalString(config.cursor);
      if (cursor !== undefined) query.cursor = cursor;
      if (config.limit !== undefined) query.limit = config.limit;
      return { method: "GET", path: "/api/v1/labels", query };
    }
    case "label.get":
      return { method: "GET", path: `/api/v1/labels/${id(config.labelId, "labelId", op)}` };
    case "label.create": {
      const body: Record<string, unknown> = { name: need(config.name, "name", op) };
      const color = optionalString(config.color);
      if (color !== undefined) body.color = color;
      if (config.order !== undefined) body.order = config.order;
      if (config.isFavorite !== undefined) body.is_favorite = config.isFavorite;
      return { method: "POST", path: "/api/v1/labels", body };
    }
    case "label.update": {
      const body: Record<string, unknown> = {};
      const name = optionalString(config.name);
      const color = optionalString(config.color);
      if (name !== undefined) body.name = name;
      if (color !== undefined) body.color = color;
      if (config.order !== undefined) body.order = config.order;
      if (config.isFavorite !== undefined) body.is_favorite = config.isFavorite;
      return {
        method: "POST",
        path: `/api/v1/labels/${id(config.labelId, "labelId", op)}`,
        body,
      };
    }
    case "label.delete":
      return {
        method: "DELETE",
        path: `/api/v1/labels/${id(config.labelId, "labelId", op)}`,
      };
  }

  throw new Error(`Unknown Todoist operation "${op}"`);
}
