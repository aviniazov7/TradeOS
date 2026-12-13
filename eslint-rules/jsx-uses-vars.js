// Local copy of what `react/jsx-uses-vars` does, without adding
// eslint-plugin-react: a variable used only as a JSX tag (`<m.div>`,
// `<Card>`) counts as used, so `no-unused-vars` stops flagging it.
// A plain lowercase tag (`<div>`) is an HTML element, not a variable.
const jsxUsesVars = {
  meta: {
    type: 'problem',
    docs: { description: 'Mark variables used as JSX tags as used' },
    schema: [],
  },
  create(context) {
    const sourceCode = context.sourceCode;
    return {
      JSXOpeningElement(node) {
        let name = node.name;
        const member = name.type === 'JSXMemberExpression';
        while (name.type === 'JSXMemberExpression') name = name.object;
        if (name.type !== 'JSXIdentifier') return;
        if (!member && /^[a-z]/.test(name.name)) return;
        sourceCode.markVariableAsUsed(name.name, node);
      },
    };
  },
};

export default jsxUsesVars;
