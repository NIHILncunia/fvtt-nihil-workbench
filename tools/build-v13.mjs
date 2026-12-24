import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = fileURLToPath(new URL(
  '../',
  import.meta.url,
));
const runtimePaths = ['scripts', 'styles', 'templates', 'assets', 'data'];
const packLogs = new Set(['LOCK', 'LOG', 'LOG.old']);

export function createV13Manifest(
  manifest,
  { tag = `v${manifest.version}`, repoUrl = manifest.url } = {},
) {
  if (tag !== `v${manifest.version}`) throw new Error(`module.json 버전 ${manifest.version}과 태그 ${tag}가 다릅니다.`);
  return {
    ...manifest,
    url: repoUrl,
    compatibility: { minimum: '13', verified: '13.351', maximum: '13' },
    manifest: `${repoUrl}/releases/latest/download/module-v13.json`,
    download: `${repoUrl}/releases/download/${tag}/module-v13.zip`,
    relationships: {
      ...manifest.relationships,
      systems: manifest.relationships.systems.map((system) => system.id === 'dnd5e'
        ? { ...system, compatibility: { minimum: '5.2.4', verified: '6.1.1' } }
        : system),
    },
    packs: manifest.packs.map((pack) => ({
      ...pack,
      path: path.posix.join(
        'packs-v13',
        pack.name,
      ),
    })),
  };
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

// 팩의 데이터 파일(.ldb) 이름과 크기가 같으면 같은 팩으로 본다.
// Foundry가 열면 로그·MANIFEST·CURRENT는 새로 쓰므로 비교에서 뺀다.
async function packDataFiles(folder) {
  const files = new Map();
  for (const name of await readdir(folder)) {
    if (!name.endsWith('.ldb')) continue;
    files.set(
      name,
      (await stat(path.join(
        folder,
        name,
      ))).size,
    );
  }
  return files;
}

export async function samePackData(
  source,
  target,
) {
  if (!await exists(target) || !await exists(path.join(
    target,
    'CURRENT',
  ))) return false;
  const left = await packDataFiles(source);
  const right = await packDataFiles(target);
  if (left.size !== right.size) return false;
  for (const [name, size] of left) {
    if (right.get(name) !== size) return false;
  }
  return true;
}

// 옛 폴더를 먼저 옆으로 옮긴 뒤 새 폴더를 넣는다.
// Foundry가 파일을 붙잡고 있으면 옮기기에서 바로 실패하므로, 반쯤 지워진 폴더가 남지 않는다.
export async function replaceFolder(
  source,
  target,
) {
  const retired = `${target}.old-${process.pid}`;
  if (await exists(target)) {
    try {
      await rename(
        target,
        retired,
      );
    } catch (error) {
      throw new Error(`${target}를 Foundry가 쓰는 중이라 바꾸지 못했습니다. 월드를 닫고 다시 빌드하십시오. (${error.code ?? error.message})`);
    }
  }
  await mkdir(
    path.dirname(target),
    { recursive: true },
  );
  await rename(
    source,
    target,
  );
  try {
    await rm(
      retired,
      { recursive: true, force: true },
    );
  } catch (error) {
    console.warn(`옛 폴더 ${retired}를 지우지 못해 남겨 둡니다. (${error.code ?? error.message})`);
  }
}

export async function buildV13({
  outputRoot = path.join(
    repository,
    'dist',
  ),
  tag,
  repoUrl,
} = {}) {
  const manifest = createV13Manifest(
    JSON.parse(await readFile(
      path.join(
        repository,
        'module.json',
      ),
      'utf8',
    )),
    { tag, repoUrl },
  );
  outputRoot = path.resolve(outputRoot);
  await mkdir(
    outputRoot,
    { recursive: true },
  );
  const staging = await mkdtemp(path.join(
    outputRoot,
    '.v13-',
  ));
  const output = path.join(
    outputRoot,
    'v13',
  );
  const document = `${JSON.stringify(
    manifest,
    null,
    2,
  )}\n`;
  try {
    for (const entry of runtimePaths) {
      await cp(
        path.join(
          repository,
          entry,
        ),
        path.join(
          staging,
          entry,
        ),
        { recursive: true },
      );
    }
    await mkdir(
      output,
      { recursive: true },
    );
    // 코드 폴더는 하나씩 바꿔 이전 판에서 사라진 파일이 남지 않게 한다.
    for (const entry of runtimePaths) {
      await replaceFolder(
        path.join(
          staging,
          entry,
        ),
        path.join(
          output,
          entry,
        ),
      );
    }
    // 팩은 로컬 Foundry가 열어 두고 쓰는 중일 수 있다. 데이터 파일이 같으면 그대로 둔다.
    for (const pack of manifest.packs) {
      const source = path.join(
        repository,
        pack.path,
      );
      const target = path.join(
        output,
        pack.path,
      );
      if (await samePackData(
        source,
        target,
      )) continue;
      const packStaging = path.join(
        staging,
        pack.path,
      );
      await cp(
        source,
        packStaging,
        { recursive: true, filter: (entry) => !packLogs.has(path.basename(entry)) },
      );
      await replaceFolder(
        packStaging,
        target,
      );
    }
    for (const entry of await readdir(output)) {
      if (runtimePaths.includes(entry) || entry === 'module.json') continue;
      if (entry === 'packs-v13' && manifest.packs.length) continue;
      await rm(
        path.join(
          output,
          entry,
        ),
        { recursive: true, force: true },
      );
    }
    await writeFile(
      path.join(
        output,
        'module.json',
      ),
      document,
    );
    await writeFile(
      path.join(
        outputRoot,
        'module-v13.json',
      ),
      document,
    );
    return manifest;
  } finally {
    await rm(
      staging,
      { recursive: true, force: true },
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildV13({ tag: process.env.TAG, repoUrl: process.env.REPO_URL });
}
