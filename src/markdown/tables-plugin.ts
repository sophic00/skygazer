import { defineHastPlugin } from 'satteri';

/** Lets the keyboard reach tables, because wide ones scroll inside their own box (global.css). */
export function createTablesPlugin() {
  return defineHastPlugin({
    name: 'keyboard-scrollable-tables',
    element: {
      filter: ['table'],
      visit(node, ctx) {
        ctx.setProperty(node, 'tabIndex', 0);
      },
    },
  });
}
