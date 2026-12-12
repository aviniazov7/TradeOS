import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import jsxUsesVars from './jsx-uses-vars.js';

const linter = new Linter({ configType: 'flat' });

function unusedNames(code, withRule = true) {
  const config = [{
    files: ['**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { local: { rules: { 'jsx-uses-vars': jsxUsesVars } } },
    rules: {
      ...(withRule ? { 'local/jsx-uses-vars': 'error' } : {}),
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  }];
  return linter.verify(code, config, { filename: 'x.jsx' })
    .filter((msg) => msg.ruleId === 'no-unused-vars')
    .map((msg) => msg.message.split("'")[1]);
}

describe('local/jsx-uses-vars', () => {
  it('counts <m.div> as a use of m', () => {
    const code = "import { m } from 'framer-motion';\nexport const A = () => <m.div />;\n";
    expect(unusedNames(code, false)).toEqual(['m']);
    expect(unusedNames(code)).toEqual([]);
  });

  it('counts a nested member tag by its root', () => {
    const code = "import ui from './ui';\nexport const A = () => <ui.form.Field />;\n";
    expect(unusedNames(code)).toEqual([]);
  });

  it('counts a component passed as a parameter and used as a tag', () => {
    const code = 'export function Tile({ icon: Icon }) { return <Icon />; }\n';
    expect(unusedNames(code, false)).toEqual(['Icon']);
    expect(unusedNames(code)).toEqual([]);
  });

  it('still reports m when it is imported and never used', () => {
    const code = "import { m } from 'framer-motion';\nexport const A = () => <div />;\n";
    expect(unusedNames(code)).toEqual(['m']);
  });

  it('does not treat an HTML tag as a variable', () => {
    const code = "const div = 1;\nexport const A = () => <div />;\n";
    expect(unusedNames(code)).toEqual(['div']);
  });
});

describe('eslint.config.js', () => {
  it('turns the local rule on for app files', async () => {
    const { default: config } = await import('../eslint.config.js');
    const app = config.find((entry) => entry.rules?.['local/jsx-uses-vars']);
    expect(app.rules['local/jsx-uses-vars']).toBe('error');
    expect(app.plugins.local.rules['jsx-uses-vars']).toBe(jsxUsesVars);
  });
});

describe('no-unused-vars in eslint.config.js', () => {
  async function appErrors(code) {
    const { default: config } = await import('../eslint.config.js');
    return linter.verify(code, config, { filename: 'src/sample.jsx' })
      .filter((msg) => msg.ruleId === 'no-unused-vars')
      .map((msg) => msg.message.split("'")[1]);
  }

  it('does not flag a field dropped next to a rest element', async () => {
    expect(await appErrors('export const strip = (list) => list.map(({ chart, ...rest }) => rest);\n')).toEqual([]);
  });

  it('still flags a plain unused variable', async () => {
    expect(await appErrors('const chart = 1;\nexport const x = 2;\n')).toEqual(['chart']);
  });
});
