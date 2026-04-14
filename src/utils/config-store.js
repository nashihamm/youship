import fs from 'fs-extra';
import path from 'path';
import os from 'os';

const HOME = os.homedir();
const SHIPDROID_DIR = path.join(HOME, '.shipdroid');
const GLOBAL_CONFIG = path.join(SHIPDROID_DIR, 'config.json');
const PROJECTS_DIR = path.join(SHIPDROID_DIR, 'projects');

export async function loadGlobalConfig() {
  try {
    if (await fs.pathExists(GLOBAL_CONFIG)) {
      return await fs.readJson(GLOBAL_CONFIG);
    }
  } catch {}
  return {};
}

export async function saveGlobalConfig(data) {
  await fs.ensureDir(SHIPDROID_DIR);
  await fs.writeJson(GLOBAL_CONFIG, data, { spaces: 2 });
}

export async function loadProjectConfig(repoDir) {
  const file = path.join(repoDir, '.shipdroid.json');
  if (!(await fs.pathExists(file))) return null;
  try {
    return await fs.readJson(file);
  } catch {
    return null;
  }
}

export async function saveProjectConfig(repoDir, data) {
  const file = path.join(repoDir, '.shipdroid.json');
  await fs.writeJson(file, data, { spaces: 2 });

  const gitignore = path.join(repoDir, '.gitignore');
  if (await fs.pathExists(gitignore)) {
    let content = await fs.readFile(gitignore, 'utf8');
    const needed = ['.shipdroid.json', 'key.properties'];
    let changed = false;
    for (const entry of needed) {
      const re = new RegExp('^' + entry.replace(/\./g, '\\.') + '\\s*$', 'm');
      if (!re.test(content)) {
        if (!content.endsWith('\n')) content += '\n';
        content += entry + '\n';
        changed = true;
      }
    }
    if (changed) await fs.writeFile(gitignore, content);
  }
}

export async function listSavedProjects() {
  if (!(await fs.pathExists(PROJECTS_DIR))) return [];
  const entries = await fs.readdir(PROJECTS_DIR);
  const results = [];
  for (const dir of entries) {
    const cfgFile = path.join(PROJECTS_DIR, dir, 'repo', '.shipdroid.json');
    if (!(await fs.pathExists(cfgFile))) continue;
    try {
      const cfg = await fs.readJson(cfgFile);
      const outDir = path.join(PROJECTS_DIR, dir, 'output');
      let lastBuild = null;
      if (await fs.pathExists(outDir)) {
        const files = (await fs.readdir(outDir)).filter((f) => f.endsWith('.aab'));
        let newest = 0;
        for (const f of files) {
          const stat = await fs.stat(path.join(outDir, f));
          if (stat.mtimeMs > newest) {
            newest = stat.mtimeMs;
            lastBuild = path.join(outDir, f);
          }
        }
      }
      results.push({ dir, cfg, lastBuild });
    } catch {}
  }
  return results;
}
