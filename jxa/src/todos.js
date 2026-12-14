/**
 * Todo operations for Things 3
 */

import { mapTodo, formatTags, scheduleItem, parseLocalDate } from './utils.js';

export class TodoOperations {
  
  /**
   * Add a new todo
   */
  static add(things, params) {
    // Resolve the target project/area BEFORE creating anything, so a bad
    // list_id/list_title fails cleanly instead of leaving a stray to-do in
    // the Inbox (issue #25).
    const target = resolveListTarget(things, params);

    // Create the todo
    const todoProps = {
      name: params.name
    };
    
    if (params.notes) {
      todoProps.notes = params.notes;
    }
    
    const todo = things.ToDo(todoProps);

    // Always create at the top level. Pushing onto project.toDos or
    // area.toDos is not a supported insertion: Things files the to-do in
    // the Inbox and leaves `todo` as a specifier that no longer resolves,
    // so the next read throws "Can't get object" (issue #25).
    things.toDos.push(todo);

    // Then move it by assigning the container property.
    if (target) {
      try {
        if (target.type === 'project') {
          todo.project = target.item;
        } else {
          todo.area = target.item;
        }
      } catch (e) {
        // Don't leave a misfiled to-do behind: move it to the Trash.
        try { things.delete(todo); } catch (e2) {}
        throw new Error(`Could not add to-do to ${target.type} "${target.name}": ${e.message || e}`);
      }
    }

    // Set tags (convert array to comma-separated string)
    if (params.tags && params.tags.length > 0) {
      todo.tagNames = formatTags(params.tags);
    }

    // Schedule activation date (when to work on)
    if (params.activation_date) {
      scheduleItem(things, todo, params.activation_date);
    }

    // Set due date (when actually due)
    if (params.due_date) {
      todo.dueDate = parseLocalDate(params.due_date);
    }
    
    // Add to heading within project. Note: Things does not expose headings
    // to its scripting interface, so this is best-effort and usually a no-op.
    if (params.heading && target && target.type === 'project') {
      try {
        const project = target.item;
        const todos = project.toDos();
        const headings = todos.filter(t => t.name() === params.heading);
        if (headings.length > 0) {
          const heading = headings[0];
          const headingIndex = todos.indexOf(heading);
          things.move(todo, { to: project.toDos[headingIndex] });
        }
      } catch (e) {
        // Heading not found or move failed
      }
    }
    
    return mapTodo(todo);
  }
  
  /**
   * Update an existing todo
   */
  static update(things, params) {
    // Try to find the item as either a todo or a project
    let todo = null;
    let isProject = false;
    
    try {
      todo = things.toDos.byId(params.id);
    } catch (e) {
      try {
        todo = things.projects.byId(params.id);
        isProject = true;
      } catch (e2) {
        throw new Error(`Todo/Project with id ${params.id} not found`);
      }
    }
    
    // Update basic properties
    if (params.name !== undefined) {
      todo.name = params.name;
    }
    
    if (params.notes !== undefined) {
      todo.notes = params.notes;
    }
    
    // Update tags - empty array means remove all tags
    if (params.tags !== undefined) {
      todo.tagNames = formatTags(params.tags);
    }
    
    // Update status
    if (params.completed === true) {
      todo.status = 'completed';
    } else if (params.canceled === true) {
      todo.status = 'canceled';
    }
    
    // Update dates
    if (params.activation_date !== undefined) {
      if (params.activation_date) {
        scheduleItem(things, todo, params.activation_date);
      } else {
        // Clear activation date by scheduling to far future then back
        try {
          scheduleItem(things, todo, '2099-12-31');
          things.schedule(todo, { for: null });
        } catch (e) {
          // Schedule clearing failed
        }
      }
    }
    
    if (params.due_date !== undefined) {
      todo.dueDate = params.due_date ? parseLocalDate(params.due_date) : null;
    }
    
    
    return mapTodo(todo);
  }
  
  /**
   * Get all todos, optionally filtered by project
   */
  static getAll(things, params) {
    let todos;
    
    if (params.project_uuid) {
      try {
        const project = things.projects.byId(params.project_uuid);
        todos = project.toDos();
      } catch (e) {
        return [];
      }
    } else {
      todos = things.toDos();
    }
    
    const includeItems = params.include_items !== false; // default true
    
    if (includeItems) {
      return todos.map(mapTodo);
    } else {
      // Just return basic info
      return todos.map(todo => ({
        id: todo.id(),
        name: todo.name(),
        status: todo.status()
      }));
    }
  }
}

/**
 * Resolve the project or area an add_todo call targets.
 *
 * list_id matches a project or area ID; list_title matches a project or area
 * name exactly. Returns null when neither is given, and throws when one is
 * given but nothing matches, so callers can fail before creating anything.
 *
 * Note: things.lists.byId() only addresses built-in lists (Inbox, Today, ...)
 * and can never resolve a project ID, so projects/areas are looked up directly.
 */
export function resolveListTarget(things, params) {
  if (params.list_id) {
    const id = params.list_id;
    for (const [type, collection] of [['project', things.projects], ['area', things.areas]]) {
      try {
        const item = collection.byId(id);
        const name = item.name(); // forces resolution; throws if missing
        return { type, item, name };
      } catch (e) {
        // not this kind
      }
    }
    throw new Error(`No project or area found with ID "${id}". Nothing was created.`);
  }

  if (params.list_title) {
    const title = params.list_title;
    for (const [type, collection] of [['project', things.projects], ['area', things.areas]]) {
      let matches = [];
      try {
        matches = collection.whose({ name: title })();
      } catch (e) {
        matches = [];
      }
      if (matches.length > 0) {
        // Prefer an open project over a completed/canceled one with the same name
        let item = matches[0];
        if (type === 'project') {
          for (const m of matches) {
            try {
              if (m.status() === 'open') { item = m; break; }
            } catch (e) {}
          }
        }
        return { type, item, name: title };
      }
    }
    throw new Error(`No project or area named "${title}". Nothing was created.`);
  }

  return null;
}
