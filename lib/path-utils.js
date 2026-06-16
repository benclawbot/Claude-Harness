const { isAbsolute, relative, resolve } = require('path');

function toPosix(value) {
  return String(value).replace(/\\/g, '/');
}

function escapeRegExp(value) {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

function globToRegExp(glob) {
  const source = toPosix(glob);
  let out = '';

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const next = source[i + 1];
    if (char === '*' && next === '*') {
      const after = source[i + 2];
      if (after === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i++;
      }
    } else if (char === '*') {
      out += '[^/]*';
    } else {
      out += escapeRegExp(char);
    }
  }

  return new RegExp(`^${out}$`);
}

function normalizeRelativePath(rootDir, targetPath) {
  const root = resolve(rootDir);
  const target = isAbsolute(targetPath) ? resolve(targetPath) : resolve(root, targetPath);
  const rel = relative(root, target);
  if (rel === '') return '.';
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  return toPosix(rel);
}

function matchesAnyGlob(relativePath, globs) {
  return globs.some(glob => globToRegExp(glob).test(toPosix(relativePath)));
}

module.exports = { globToRegExp, matchesAnyGlob, normalizeRelativePath, toPosix };
