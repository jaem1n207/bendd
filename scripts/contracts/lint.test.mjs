import assert from 'node:assert/strict';
import test from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint();
const path = 'src/components/theme/index.ts';

async function errors(code, filePath = path) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter(m => m.severity === 2).map(m => m.ruleId);
}

for (const code of [
  "export * from './theme';",
  "export { theme } from '../theme';",
  "import type { A } from './types';",
  "const read = () => import('../theme');",
  "import '@/components/article/ui/item';",
  "window.addEventListener('scroll', read);",
  "window.addEventListener('scroll', read, { passive: false });",
]) {
  test(code, async () => {
    assert.deepEqual(await errors(code), ['bendd/contracts']);
  });
}

test('allows internal modules, public domains, UI primitives and passive listeners', async () => {
  assert.deepEqual(
    await errors(`
    export * from '@/components/theme/ui/switcher';
    import '@/components/article';
    import '@/components/ui/button';
    window.addEventListener('scroll', read, { capture: true, passive: true });
  `),
    []
  );
});

test('rejects unvalidated MDX exports', async () => {
  const file = 'src/mdx/components/example/example.tsx';
  for (const code of [
    'export function MDXExample() { return null; }',
    'export const MDXExample = Example;',
  ]) {
    assert.deepEqual(await errors(code, file), ['bendd/contracts']);
  }
});

test('preserves the spoken separator between keyboard keys', async () => {
  const file = 'src/mdx/components/shortcut/shortcut.tsx';
  for (const attribute of ['aria-hidden="true"', 'aria-hidden={true}']) {
    const chord = `const chord = <>{i > 0 && <span ${attribute}>+</span>}<kbd>K</kbd></>;`;
    assert.deepEqual(await errors(chord, file), ['bendd/contracts']);
  }
  assert.deepEqual(
    await errors('const key = <><span>+</span><kbd>K</kbd></>;', file),
    []
  );
  assert.deepEqual(
    await errors('const icon = <span aria-hidden="true">+</span>;', file),
    []
  );
});

test('checks typed parameters, unsafe casts and braces', async () => {
  for (const code of [
    'function read(flag: boolean) {}',
    'function thisNameHasAtLeastThirtyLetters() {}',
    'const value = props as any;',
    'if (value) returnValue();',
    '// @ts-ignore\nconst value = props;',
  ]) {
    assert.equal((await errors(code)).length, 1, code);
  }
});
