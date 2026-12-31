import assert from 'node:assert/strict';
import {
  existsSync,
  globSync,
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import postcss from 'postcss';
import loadConfig from 'tailwindcss/loadConfig.js';

test('pnpm owns the single lockfile', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(pkg.packageManager, /^pnpm@/);
  assert.ok(existsSync('pnpm-lock.yaml'));
  for (const name of [
    'package-lock.json',
    'npm-shrinkwrap.json',
    'yarn.lock',
    'bun.lock',
    'bun.lockb',
  ]) {
    assert.ok(!existsSync(name), name);
  }
});

test('the App Router uses one root layout', () => {
  assert.deepEqual(globSync('src/app/**/layout.{js,jsx,ts,tsx}'), [
    'src/app/layout.tsx',
  ]);
});

test('stylesheets use HSL and Tailwind colors resolve in both themes', () => {
  const themes = new Map([
    [':root', new Map()],
    ['.dark', new Map()],
  ]);
  const invalid = [];
  for (const file of globSync('src/**/*.css')) {
    const sheet = postcss.parse(readFileSync(file, 'utf8'), { from: file });
    sheet.walkDecls(decl => {
      const value = decl.value.replace(/url\([^)]*\)/gi, '');
      if (/#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})\b|\brgba?\(/i.test(value)) {
        invalid.push(file + ':' + decl.source.start.line);
      }
      if (file === 'src/globals.css') {
        themes.get(decl.parent.selector)?.set(decl.prop, decl.value);
      }
    });
  }
  assert.deepEqual(invalid, []);

  function checkColors(colors) {
    for (const value of Object.values(colors)) {
      if (typeof value === 'object') {
        checkColors(value);
        continue;
      }
      const token = /^hsl\(var\((--[\w-]+)\)\)$/.exec(value)?.[1];
      assert.ok(token, value);
      for (const [selector, variables] of themes) {
        assert.match(
          variables.get(token) ?? '',
          /^-?[\d.]+\s+[\d.]+%\s+[\d.]+%$/,
          selector + ' ' + token
        );
      }
    }
  }
  checkColors(loadConfig(resolve('tailwind.config.ts')).theme.extend.colors);
});

test('reduced motion keeps the cursor fade but disables badge scaling', () => {
  function reducedStyles(file, selector) {
    const sheet = postcss.parse(readFileSync(file, 'utf8'));
    const styles = new Map();
    sheet.walkAtRules('media', media => {
      if (!/prefers-reduced-motion:\s*reduce\b/.test(media.params)) return;
      media.walkRules(rule => {
        if (!rule.selectors.includes(selector)) return;
        rule.walkDecls(({ prop, value }) => styles.set(prop, value));
      });
    });
    return styles;
  }

  const cursor = reducedStyles(
    'src/components/ui/cursor.module.css',
    '.cursor'
  );
  const badge = reducedStyles(
    'src/components/home/ui/craft-cursor-area.module.css',
    '.badge'
  );
  assert.equal(cursor.get('transition-duration'), '50ms');
  assert.equal(badge.get('transform'), 'none');
  assert.equal(badge.get('transition'), 'none');
});

test('commit hook validates the subject independently of the body', t => {
  const dir = mkdtempSync(resolve(tmpdir(), 'bendd-hook-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = resolve(dir, 'COMMIT_EDITMSG');
  for (const [input, expected] of [
    ['fix(mdx): 속성 검사', 0],
    ['feat!: 화면 변경\n\nBody', 0],
    ['fix: English only\n\n한국어 본문', 1],
    ['잘못된 제목', 1],
    ['Merge branch main', 0],
  ]) {
    writeFileSync(file, input);
    const result = spawnSync('sh', ['.husky/commit-msg', file]);
    assert.equal(result.status, expected, input + ' ' + result.stderr);
  }
});

test('workflow actions use commit pins and avoid blocked public repo events', () => {
  for (const file of globSync('.github/workflows/*.{yml,yaml}')) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /^permissions:/m, file);
    const uses = source.matchAll(/^\s*(?:-\s*)?uses:\s*['"]?([^'"\s#]+)/gm);
    for (const [, action] of uses) {
      if (!action.startsWith('./')) {
        assert.match(action, /@[\da-f]{40}$/i, file + ' ' + action);
      }
    }
    assert.doesNotMatch(source, /^\s*pull_request_target:/m, file);
    if (/actions\/labeler@/i.test(source)) {
      assert.doesNotMatch(source, /actions\/checkout@/i, file);
    }
  }
});

test('the labeler runs on pull requests with writable tokens', () => {
  const source = readFileSync('.github/workflows/labeler.yml', 'utf8');
  assert.match(source, /^\s+pull_request:/m);
  assert.match(
    source,
    /github\.event\.pull_request\.head\.repo\.full_name == github\.repository &&\s+github\.actor != 'dependabot\[bot\]'/
  );
  assert.match(source, /pull-requests: write/);
  assert.match(source, /uses: actions\/labeler@/);
});

test('instruction pointers resolve to files in the checkout', () => {
  const { instructions } = JSON.parse(readFileSync('opencode.json', 'utf8'));
  for (const path of instructions) {
    assert.ok(existsSync(path), path);
  }
});
