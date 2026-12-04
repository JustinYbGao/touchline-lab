// Stages the project into a directory using exactly the patterns in .dockerignore (simple names and path prefixes; no negation rules except !.env.example).
// Shared by qa/context-build.mjs (compiles the staged copy) and qa/package-release.mjs (archives it), so both describe the same build context.
import fs from 'node:fs';
import path from 'node:path';

const escape = pattern => pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');

export function loadIgnore(file = process.env.DOCKERIGNORE ?? '.dockerignore') {
  const patterns = fs.readFileSync(file, 'utf8').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  if (patterns.filter(line => line.startsWith('!')).some(line => line !== '!.env.example')) throw new Error('This staging supports no negation rules except !.env.example.');
  return patterns.filter(line => !line.startsWith('!')).map(pattern => ({ pattern, whole: new RegExp('^' + escape(pattern) + '(/|$)'), part: new RegExp('^' + escape(pattern) + '$'), bare: !pattern.includes('/') }));
}

export function isIgnored(relative, rules) {
  return rules.some(rule => rule.whole.test(relative) || (rule.bare && relative.split('/').some(part => rule.part.test(part))));
}

/** Copies the project at `root` into `dest` without anything the ignore file excludes. Returns the relative file list (sorted) and the byte total. */
export function stageContext(root, dest, rules = loadIgnore()) {
  const files = []; let bytes = 0;
  const walk = dir => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const relative = path.join(dir, entry.name);
      if (relative !== '.env.example' && isIgnored(relative, rules)) continue;
      if (entry.isDirectory()) { fs.mkdirSync(path.join(dest, relative), { recursive: true }); walk(relative); }
      else if (entry.isFile()) { fs.copyFileSync(path.join(root, relative), path.join(dest, relative)); files.push(relative); bytes += fs.statSync(path.join(root, relative)).size; }
    }
  };
  walk('');
  return { files: files.sort(), bytes };
}
