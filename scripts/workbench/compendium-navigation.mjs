export function packFolderId(value) {
  const folder = value?.folder ?? value?._source?.folder;
  return typeof folder === 'string' ? folder : folder?.id ?? folder?._id ?? null;
}

function packNode(choice) {
  return {
    key: `pack:${choice.id}`,
    id: choice.id,
    name: choice.name,
    kind: 'pack',
    icon: 'fa-solid fa-book',
    detail: choice.typeLabel,
    locked: choice.locked,
    choice,
    children: [],
  };
}

// The manifest defines the folders containing packs. A same-name outer folder is
// represented by the module itself, provided no packs sit outside that folder.
export function moduleNavigationNode(option, manifest, choices) {
  const available = new Map(choices.map(choice => [choice.id, choice]));
  const build = (folders, parent = []) => Array.from(folders ?? [], (folder, index) => {
    const path = [...parent, index];
    const children = build(folder.folders, path);
    for (const name of folder.packs ?? []) {
      const id = `${option.value}.${name}`;
      const choice = available.get(id);
      if (choice) {
        children.push(packNode(choice));
        available.delete(id);
      }
    }
    return {
      key: `group:${path.join('.')}`, name: folder.name,
      kind: 'group', icon: 'fa-solid fa-folder', color: folder.color,
      children,
    };
  });
  let children = build(manifest?.packFolders);
  if (children.length === 1 && children[0].name === manifest?.title && available.size === 0) {
    children = children[0].children;
  }
  children.push(...Array.from(available.values(), packNode));
  return {
    key: `module:${option.value}`, id: option.value,
    name: manifest?.title ?? option.label,
    kind: 'module', icon: 'fa-solid fa-folder-tree',
    detail: option.label !== manifest?.title ? option.label.replace(manifest?.title ?? option.label, '').replace(/^\s*·\s*/, '') : '',
    children,
  };
}

export function resolveNavigation(nodes, path) {
  const trail = [];
  let children = nodes;
  for (const key of path) {
    const node = children.find(entry => entry.key === key);
    if (!node) break;
    trail.push(node);
    children = node.children;
  }
  return { trail, children };
}

export function packFolderNavigation(folders) {
  const list = Array.from(folders?.values?.() ?? []);
  const byId = new Map(list.map(folder => [folder.id ?? folder._id, folder]));
  const parents = new Map(list.map(folder => {
    const id = folder.id ?? folder._id;
    const parent = packFolderId(folder);
    return [id, byId.has(parent) && parent !== id ? parent : null];
  }));
  // If a malformed folder chain loops, promote that folder to the pack root.
  for (const id of parents.keys()) {
    const seen = new Set([id]);
    let parent = parents.get(id);
    while (parent) {
      if (seen.has(parent)) {
        parents.set(id, null);
        break;
      }
      seen.add(parent);
      parent = parents.get(parent);
    }
  }
  const build = parent => list.filter(folder => parents.get(folder.id ?? folder._id) === parent)
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name, 'ko'))
    .map(folder => ({
      key: `folder:${folder.id ?? folder._id}`, id: folder.id ?? folder._id,
      name: folder.name, color: folder.color, kind: 'folder', icon: 'fa-solid fa-folder',
      children: build(folder.id ?? folder._id),
    }));
  return { children: build(null), parents, byId };
}

export function scopedPackEntries(index, folders, currentFolderId, query = '') {
  const search = query.trim().toLocaleLowerCase();
  const { parents, byId } = folders;
  return Array.from(index.values()).flatMap(entry => {
    const folder = packFolderId(entry);
    const parent = byId.has(folder) ? folder : null;
    const names = [];
    let belongs = parent === currentFolderId;
    let ancestor = parent;
    while (search && ancestor) {
      names.unshift(byId.get(ancestor).name);
      ancestor = parents.get(ancestor);
      if (ancestor === currentFolderId) belongs = true;
    }
    if (!belongs || (search && !String(entry.name).toLocaleLowerCase().includes(search))) return [];
    return [{ ...entry, folderPath: search ? names.join(' / ') : '' }];
  }).sort((left, right) => String(left.name).localeCompare(String(right.name), 'ko'));
}
