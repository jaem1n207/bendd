import { relative, sep } from 'node:path';

export const contracts = {
  meta: { schema: [], type: 'problem' },
  create(context) {
    const file = relative(context.cwd, context.filename).split(sep).join('/');
    const domain = file.match(/^src\/components\/([^/]+)\//)?.[1];
    const report = (node, message) => context.report({ node, message });

    function checkSource({ source }) {
      const name = source?.value;
      if (typeof name !== 'string') {
        return;
      }
      if (/^\.{1,2}(?:\/|$)/.test(name)) {
        report(source, 'Use @/ for source imports and re-exports.');
        return;
      }

      const target = name.match(/^@\/components\/([^/]+)\/(.+)$/);
      if (!target || target[1] === domain || target[1] === 'ui') {
        return;
      }
      if (name === '@/components/webmcp/server') {
        return;
      }
      report(source, 'Import the public domain entry point.');
    }

    function checkScroll(node) {
      const [event, , options] = node.arguments;
      if (event?.value !== 'scroll') {
        return;
      }
      const passive = options?.properties?.findLast(
        p =>
          p.type === 'SpreadElement' ||
          p.computed ||
          (p.key.name ?? p.key.value) === 'passive'
      );
      if (passive?.value?.value !== true || passive.computed) {
        report(node, 'Register scroll listeners with passive: true.');
      }
    }

    function checkSeparator(node) {
      if (node.value.trim() !== '+') {
        return;
      }
      const hidden = node.parent.openingElement?.attributes.find(
        attr => attr.name?.name === 'aria-hidden'
      )?.value;
      if (hidden?.value !== 'true' && hidden?.expression?.value !== true) {
        return;
      }
      const group = context.sourceCode
        .getAncestors(node)
        .slice(0, -1)
        .findLast(
          parent =>
            parent.type === 'JSXElement' || parent.type === 'JSXFragment'
        );
      if (
        group?.children.some(child => child.openingElement?.name.name === 'kbd')
      ) {
        report(node, 'Keep the keyboard chord separator accessible.');
      }
    }

    function checkExport(node) {
      checkSource(node);
      if (!file.startsWith('src/mdx/components/')) {
        return;
      }
      const decl = node.declaration;
      for (const item of decl?.declarations ?? [decl]) {
        if (!item?.id?.name?.startsWith('MDX') || item.type.startsWith('TS')) {
          continue;
        }
        if (item.init?.callee?.name !== 'createMDXComponent') {
          report(item, 'Validate MDX props with createMDXComponent.');
        }
      }
    }

    return {
      JSXText: checkSeparator,
      ImportDeclaration: checkSource,
      ImportExpression: checkSource,
      ExportAllDeclaration: checkSource,
      ExportNamedDeclaration: checkExport,
      'CallExpression[callee.property.name="addEventListener"]': checkScroll,
    };
  },
};
