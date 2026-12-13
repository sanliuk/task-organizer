#!/usr/bin/env node
/**
 * Publishes this repository to the public one as a *snapshot*: the tracked tree of
 * HEAD and nothing else — no history, no untracked or ignored files (.env, task
 * exports, local settings). The public repo never gets edited by hand, so the two
 * trees stay identical and a release is mechanical.
 *
 *   npm run public:check                         report only: what would change + privacy scan
 *   npm run public:publish -- -m "message"       the same checks, then export, commit, push
 *       --images-reviewed                        required when images changed (see below)
 *
 * Publishing refuses to run when:
 *   - the privacy scan finds anything;
 *   - the public repo has local changes, or commits that are not here (someone edited
 *     it directly — that edit would be silently reverted);
 *   - images changed and --images-reviewed is missing: an image can't be scanned,
 *     someone has to look at it (a screenshot once carried a private note).
 *
 * Private values are read at run time and never written in this file:
 *   - .env: the Supabase URL and project ref, the anon key, the owner's email;
 *   - .private-terms (gitignored): one word or phrase per line, `#` for comments —
 *     real project names, people, anything that must never appear in public;
 *   - the home directory path, so a pasted local path can't leak the username.
 *
 * The public repo is ../task-organizer-public, or PUBLIC_REPO_DIR if set.
 *
 * `--hook` is the Claude Code PostToolUse entry point (.claude/settings.local.json):
 * after a `git push` of this repo it runs the check and tells Claude to ask the
 * author whether to publish. It never publishes by itself.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PRIVATE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.resolve(process.env.PUBLIC_REPO_DIR || path.join(PRIVATE_DIR, '..', 'task-organizer-public'));

const git = (cwd, args, opts = {}) =>
  execFileSync('git', args, { cwd, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'], ...opts });
const gitText = (cwd, args) => git(cwd, args, { encoding: 'utf8' }).trim();

/** Paths that must never be tracked, whatever .gitignore says on the day. */
const FORBIDDEN_PATHS = [
  /^\.env$/,
  /^\.env\.(?!example$)/,
  /(^|\/)taskmanager-[^/]*\.md$/,
  /^\.claude\/settings\.local\.json$/,
  /^supabase\/\.temp\//,
  /^\.private-terms$/,
];

/** Things that look like credentials or personal data in any repository. */
const PATTERNS = [
  { label: 'JWT (Supabase anon/service key?)', re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  { label: 'Supabase API key', re: /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}/g },
  { label: 'Supabase project URL', re: /\b[a-z]{20}\.supabase\.co\b/g },
  { label: 'Supabase project ref', re: /project_id\s*=\s*"[a-z]{20}"/g },
  { label: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { label: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}/g },
  { label: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { label: 'Stripe key', re: /\b[rs]k_(?:live|test)_[A-Za-z0-9]{10,}/g },
  {
    label: 'email address',
    re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    // Placeholders in the docs and the CI are fine; any other address is not.
    allow: m => /@example\.(?:com|org|net)$/i.test(m) || /^your[._]?email@/i.test(m),
  },
];

const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|avif|bmp|ico|svg|mp4|mov|webm|pdf)$/i;

function parseEnvFile(file) {
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].replace(/\s+#.*$/, '').trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (value) env[m[1]] = value;
  }
  return env;
}

/** Literal strings that are private to this machine/author. Values are never printed. */
function loadPrivateTerms() {
  const terms = [];
  const env = parseEnvFile(path.join(PRIVATE_DIR, '.env'));
  const url = env.VITE_SUPABASE_URL;
  if (url) {
    terms.push({ label: 'Supabase URL from .env', value: url.replace(/\/+$/, '') });
    const ref = url.match(/^https?:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1];
    if (ref) terms.push({ label: 'Supabase project ref from .env', value: ref });
  }
  if (env.VITE_SUPABASE_ANON_KEY) terms.push({ label: 'anon key from .env', value: env.VITE_SUPABASE_ANON_KEY });
  if (env.VITE_OWNER_EMAIL) terms.push({ label: 'owner email from .env', value: env.VITE_OWNER_EMAIL });

  // Every spelling a local path gets pasted in: C:\Users\x, C:/Users/x, /c/Users/x.
  const home = os.homedir();
  if (home && home.length > 4) {
    const slashed = home.replace(/\\/g, '/');
    const variants = new Set([home, slashed, slashed.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`)]);
    for (const value of variants) terms.push({ label: 'home directory path', value });
  }

  const termsFile = path.join(PRIVATE_DIR, '.private-terms');
  if (fs.existsSync(termsFile)) {
    for (const raw of fs.readFileSync(termsFile, 'utf8').split(/\r?\n/)) {
      const value = raw.replace(/#.*$/, '').trim();
      if (value.length >= 3) terms.push({ label: '.private-terms entry', value });
    }
  }
  return terms;
}

/** path → { mode, sha } for every blob in `rev`. */
function lsTree(cwd, rev = 'HEAD') {
  const out = git(cwd, ['ls-tree', '-r', '-z', rev], { encoding: 'utf8' });
  const tree = new Map();
  for (const entry of out.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    const [mode, type, sha] = entry.slice(0, tab).split(' ');
    if (type !== 'blob') throw new Error(`Unsupported ${type} entry: ${entry.slice(tab + 1)}`);
    tree.set(entry.slice(tab + 1), { mode, sha });
  }
  return tree;
}

/** sha → Buffer, read with a single `git cat-file --batch`. Raw blobs, no eol conversion. */
function readBlobs(cwd, shas) {
  const unique = [...new Set(shas)];
  const blobs = new Map();
  if (!unique.length) return blobs;
  const out = git(cwd, ['cat-file', '--batch'], { input: unique.join('\n') + '\n' });
  let pos = 0;
  while (pos < out.length) {
    const nl = out.indexOf(0x0a, pos);
    const [sha, type, size] = out.toString('utf8', pos, nl).split(' ');
    if (type === 'missing') throw new Error(`Missing object ${sha}`);
    const start = nl + 1;
    blobs.set(sha, out.subarray(start, start + Number(size)));
    pos = start + Number(size) + 1;
  }
  return blobs;
}

const isBinary = buf => buf.subarray(0, 8000).includes(0);
const mask = s => (s.length <= 6 ? '***' : `${s.slice(0, 3)}…(${s.length} chars)`);

function scanPrivacy(tree, blobs) {
  const findings = [];
  const terms = loadPrivateTerms();
  for (const [file, { sha }] of tree) {
    if (FORBIDDEN_PATHS.some(re => re.test(file))) {
      findings.push({ file, line: 0, label: 'file that must never be published' });
    }
    const buf = blobs.get(sha);
    if (!buf || isBinary(buf)) continue;
    const lines = buf.toString('utf8').split('\n');
    lines.forEach((text, i) => {
      const lower = text.toLowerCase();
      for (const { label, value } of terms) {
        if (lower.includes(value.toLowerCase())) findings.push({ file, line: i + 1, label, excerpt: mask(value) });
      }
      for (const { label, re, allow } of PATTERNS) {
        for (const m of text.matchAll(re)) {
          if (allow?.(m[0])) continue;
          findings.push({ file, line: i + 1, label, excerpt: mask(m[0]) });
        }
      }
    });
  }
  return { findings, termCount: terms.length };
}

function publicState() {
  if (!fs.existsSync(PUBLIC_DIR)) throw new Error(`Public repo not found at ${PUBLIC_DIR} (set PUBLIC_REPO_DIR).`);
  const state = { dirty: '', ahead: 0, behind: 0, fetched: true };
  state.dirty = gitText(PUBLIC_DIR, ['status', '--porcelain']);
  try {
    git(PUBLIC_DIR, ['fetch', '--quiet']);
  } catch {
    state.fetched = false;
  }
  try {
    const [ahead, behind] = gitText(PUBLIC_DIR, ['rev-list', '--left-right', '--count', 'HEAD...@{u}']).split(/\s+/).map(Number);
    Object.assign(state, { ahead, behind });
  } catch {
    /* no upstream configured: nothing to compare against */
  }
  return state;
}

function diffTrees(from, to) {
  const added = [], modified = [], deleted = [];
  for (const [file, entry] of to) {
    const old = from.get(file);
    if (!old) added.push(file);
    else if (old.sha !== entry.sha || old.mode !== entry.mode) modified.push(file);
  }
  for (const file of from.keys()) if (!to.has(file)) deleted.push(file);
  return { added, modified, deleted };
}

function analyse() {
  const privTree = lsTree(PRIVATE_DIR);
  const pubTree = lsTree(PUBLIC_DIR);
  const blobs = readBlobs(PRIVATE_DIR, [...privTree.values()].map(e => e.sha));
  const changes = diffTrees(pubTree, privTree);
  const images = [...changes.added, ...changes.modified].filter(f => IMAGE_EXT.test(f) || isBinary(blobs.get(privTree.get(f).sha)));
  const privacy = scanPrivacy(privTree, blobs);
  const pub = publicState();
  const uncommitted = gitText(PRIVATE_DIR, ['status', '--porcelain', '--untracked-files=no']);
  const head = gitText(PRIVATE_DIR, ['rev-parse', '--short', 'HEAD']);
  const count = changes.added.length + changes.modified.length + changes.deleted.length;
  return { privTree, blobs, changes, count, images, privacy, pub, uncommitted, head };
}

function report(a) {
  const out = [];
  out.push(`Private HEAD ${a.head} → public repo ${PUBLIC_DIR}`);
  if (a.uncommitted) out.push('! Uncommitted changes here are NOT published: only HEAD is.');
  if (!a.pub.fetched) out.push('! Could not fetch the public remote: its state may be stale.');
  if (a.pub.dirty) out.push('✗ The public repo has local changes. Never edit it by hand: clean it first.');
  if (a.pub.behind) out.push(`✗ The public repo is ${a.pub.behind} commit(s) behind its remote: something was published from elsewhere or edited directly.`);
  if (a.pub.ahead) out.push(`! The public repo has ${a.pub.ahead} unpushed commit(s): publishing pushes them too.`);

  if (!a.count) {
    out.push('✓ Already aligned: the public tree is identical to HEAD.');
  } else {
    out.push(`Changes to publish (${a.count}):`);
    for (const f of a.changes.added) out.push(`  A ${f}`);
    for (const f of a.changes.modified) out.push(`  M ${f}`);
    for (const f of a.changes.deleted) out.push(`  D ${f}`);
  }
  if (a.images.length) {
    out.push(`! ${a.images.length} image/binary file(s) changed — they can't be scanned, look at them before publishing:`);
    for (const f of a.images) out.push(`  ${f}`);
  }
  const { findings, termCount } = a.privacy;
  if (findings.length) {
    out.push(`✗ Privacy scan: ${findings.length} finding(s). Nothing may be published until they are fixed here:`);
    for (const f of findings) out.push(`  ${f.file}${f.line ? `:${f.line}` : ''}  ${f.label}${f.excerpt ? `  [${f.excerpt}]` : ''}`);
  } else {
    out.push(`✓ Privacy scan: clean (${a.privTree.size} files, ${termCount} private terms, ${PATTERNS.length} patterns).`);
  }
  return out.join('\n');
}

const blockers = a => a.privacy.findings.length > 0 || !!a.pub.dirty || a.pub.behind > 0;

function publish(a, message, imagesReviewed) {
  if (blockers(a)) throw new Error('Not published: fix the ✗ items above first.');
  if (!a.count) return 'Nothing to publish.';
  if (a.images.length && !imagesReviewed) {
    throw new Error('Not published: images changed. Look at them, then re-run with --images-reviewed.');
  }
  if (!message) throw new Error('Not published: a commit message is required (-m "...").');

  try {
    for (const file of [...a.changes.added, ...a.changes.modified]) {
      const { sha, mode } = a.privTree.get(file);
      const target = path.join(PUBLIC_DIR, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, a.blobs.get(sha));
      if (process.platform !== 'win32') fs.chmodSync(target, mode === '100755' ? 0o755 : 0o644);
    }
    for (const file of a.changes.deleted) fs.rmSync(path.join(PUBLIC_DIR, file), { force: true });
    git(PUBLIC_DIR, ['add', '-A']);

    // The guarantee the whole scheme rests on: the public tree is HEAD's tree, byte for byte.
    const want = gitText(PRIVATE_DIR, ['rev-parse', 'HEAD^{tree}']);
    const got = gitText(PUBLIC_DIR, ['write-tree']);
    if (want !== got) throw new Error(`Exported tree ${got} differs from HEAD's ${want}.`);
  } catch (error) {
    // The public working tree was clean before we started: put it back exactly so.
    git(PUBLIC_DIR, ['reset', '--hard', '--quiet', 'HEAD']);
    git(PUBLIC_DIR, ['clean', '-fd', '--quiet']);
    throw error;
  }

  console.log(gitText(PUBLIC_DIR, ['status', '--short']));
  git(PUBLIC_DIR, ['commit', '--quiet', '-m', message]);
  execFileSync('git', ['push'], { cwd: PUBLIC_DIR, stdio: 'inherit' });
  return `✓ Published as public ${gitText(PUBLIC_DIR, ['rev-parse', '--short', 'HEAD'])}.`;
}

/** `git push`, `git -C dir push`… but not `git stash push`. */
const GIT_PUSH = /\bgit(?:\s+-C\s+\S+|\s+-c\s+\S+|\s+--[\w-]+(?:=\S+)?)*\s+push\b/;

const isInside = (dir, target) => {
  const rel = path.relative(dir, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/** Claude Code PostToolUse hook: after `git push` of this repo, ask before publishing. */
function hook() {
  let input = {};
  try {
    input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return;
  }
  const command = String(input.tool_input?.command || '');
  if (!GIT_PUSH.test(command) || /task-organizer-public/.test(command)) return;
  if (!isInside(PRIVATE_DIR, path.resolve(input.cwd || process.cwd()))) return;

  const say = additionalContext => process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext },
  }));
  try {
    const a = analyse();
    if (!a.count && !blockers(a)) return;
    const verdict = blockers(a)
      ? 'There are ✗ items: tell the author about them right away, before anything else.'
      : 'Ask the author whether to publish these changes to the public repo too. Only on a yes: ' +
        'look at any changed image, then run `npm run public:publish -- -m "<message in Italian>"`' +
        (a.images.length ? ' with --images-reviewed' : '') + '.';
    say(`Private repo pushed. Public repo check:\n${report(a)}\n\n${verdict}`);
  } catch (error) {
    say(`Private repo pushed, but the public repo check failed: ${error.message}. Tell the author.`);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--hook')) return hook();
  const m = args.findIndex(arg => arg === '-m' || arg === '--message');
  const a = analyse();
  console.log(report(a));
  if (!args.includes('--publish')) {
    process.exitCode = blockers(a) ? 1 : 0;
    return;
  }
  console.log(publish(a, m >= 0 ? args[m + 1] : undefined, args.includes('--images-reviewed')));
}

try {
  main();
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
