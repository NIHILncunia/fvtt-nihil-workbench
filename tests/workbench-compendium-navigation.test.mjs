import assert from 'node:assert/strict';
import test from 'node:test';
import {
  moduleNavigationNode,
  packFolderNavigation,
  resolveNavigation,
  scopedPackEntries,
} from '../scripts/workbench/compendium-navigation.mjs';

test('Module traversal retains empty folders and resolves distinct packs through their full paths', () => {
  const option = { value: 'ncoc', label: 'NCOC Rule Data' };
  const manifest = {
    title: option.label,
    packFolders: new Set([{
      name: option.label,
      folders: new Set([
        { name: 'Base', folders: [{ name: '룩스테라', packs: ['items'] }] },
        { name: 'Core', packs: ['phb'] },
        { name: 'Extend', folders: [] },
      ]),
    }]),
  };
  const choices = ['items', 'phb'].map(name => ({
    id: `ncoc.${name}`, name: '아이템', typeLabel: '아이템',
  }));
  const root = moduleNavigationNode(option, manifest, choices);
  assert.deepEqual(root.children.map(node => node.name), ['Base', 'Core', 'Extend']);
  const { trail, children } = resolveNavigation([root], [root.key, root.children[0].key, root.children[0].children[0].key]);
  assert.deepEqual(trail.map(node => node.name), [option.label, 'Base', '룩스테라']);
  assert.equal(children[0].id, 'ncoc.items');
  assert.equal(root.children[1].children[0].id, 'ncoc.phb');
});

test('Pack document folder traversal uses IDs, includes empty folders and scopes recursive searches', () => {
  const folders = packFolderNavigation(new Map([
    ['a', { id: 'a', name: '강화석', folder: null }],
    ['b', { id: 'b', name: '빛', folder: { id: 'a' } }],
    ['c', { id: 'c', name: '가호석', folder: null }],
    ['empty', { id: 'empty', name: '빈 폴더', folder: 'a' }],
  ]));
  const index = new Map([
    ['root', { _id: 'root', name: '빛', folder: null }],
    ['one', { _id: 'one', name: '빛나는 강화석', folder: 'a' }],
    ['two', { _id: 'two', name: '빛나는 강화석 특수', folder: 'b' }],
    ['three', { _id: 'three', name: '빛나는 가호석', folder: 'c' }],
  ]);
  const parent = folders.children.find(node => node.id === 'a');
  assert.equal(parent.children.length, 2);
  assert.deepEqual(scopedPackEntries(index, folders, null).map(entry => entry._id), ['root']);
  assert.deepEqual(scopedPackEntries(index, folders, 'a').map(entry => entry._id), ['one']);
  const matches = scopedPackEntries(index, folders, 'a', '빛나는');
  assert.deepEqual(matches.map(entry => entry._id), ['one', 'two']);
  assert.equal(matches[1].folderPath, '강화석 / 빛');
});
