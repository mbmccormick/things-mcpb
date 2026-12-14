#!/usr/bin/env node

/**
 * Unit tests for add_todo target resolution (issue #25)
 *
 * Uses a mock Things object, so no Things 3 install is required.
 */

import { TestSuite, expect } from '../test-utils.js';
import { TodoOperations, resolveListTarget } from '../../jxa/src/todos.js';

const suite = new TestSuite('add_todo Target Resolution (Issue #25)');

function mockItem(id, name, status = 'open') {
  return { id: () => id, name: () => name, status: () => status };
}

function mockCollection(items) {
  return {
    byId(id) {
      const found = items.find(i => i.id() === id);
      // Like JXA: byId returns a specifier that only fails when read
      return found || { id: () => { throw new Error("Can't get object."); }, name: () => { throw new Error("Can't get object."); } };
    },
    whose(filter) {
      return () => items.filter(i => i.name() === filter.name);
    }
  };
}

function mockThings({ projects = [], areas = [] } = {}) {
  const created = [];
  return {
    created,
    projects: mockCollection(projects),
    areas: mockCollection(areas),
    lists: { byId() { throw new Error('lists.byId must not be used for projects'); } },
    ToDo(props) {
      const todo = { props, project: null, area: null };
      return todo;
    },
    toDos: { push(todo) { created.push(todo); } },
    delete() {}
  };
}

const project = mockItem('PROJ1', 'd.ai course');
const doneProject = mockItem('PROJ0', 'd.ai course', 'completed');
const area = mockItem('AREA1', 'Work');

suite.test('returns null when no list is given', () => {
  expect.toEqual(resolveListTarget(mockThings(), {}), null);
});

suite.test('resolves a project by exact name, including dots and spaces', () => {
  const t = resolveListTarget(mockThings({ projects: [project] }), { list_title: 'd.ai course' });
  expect.toEqual(t.type, 'project');
  expect.toEqual(t.item, project);
});

suite.test('prefers an open project over a completed one with the same name', () => {
  const t = resolveListTarget(mockThings({ projects: [doneProject, project] }), { list_title: 'd.ai course' });
  expect.toEqual(t.item, project);
});

suite.test('resolves a project by ID without using lists.byId', () => {
  const t = resolveListTarget(mockThings({ projects: [project] }), { list_id: 'PROJ1' });
  expect.toEqual(t.type, 'project');
  expect.toEqual(t.item, project);
});

suite.test('falls back to areas by name and by ID', () => {
  const things = mockThings({ projects: [project], areas: [area] });
  expect.toEqual(resolveListTarget(things, { list_title: 'Work' }).type, 'area');
  expect.toEqual(resolveListTarget(things, { list_id: 'AREA1' }).type, 'area');
});

suite.test('throws for an unknown name or ID', () => {
  const things = mockThings({ projects: [project] });
  expect.toThrow(() => resolveListTarget(things, { list_title: 'nope' }));
  expect.toThrow(() => resolveListTarget(things, { list_id: 'NOPE' }));
});

suite.test('add creates nothing when the target is not found', () => {
  const things = mockThings({ projects: [project] });
  expect.toThrow(() => TodoOperations.add(things, { name: 'x', list_title: 'nope' }));
  expect.toThrow(() => TodoOperations.add(things, { name: 'x', list_id: 'NOPE' }));
  expect.toEqual(things.created.length, 0);
});

await suite.run();
