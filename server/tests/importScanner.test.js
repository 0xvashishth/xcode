import { describe, it, expect } from 'vitest';
import { describeViolations, extractImports, scanWorkspace } from '../src/services/importScanner.js';

describe('extractImports', () => {
  it('finds file imports in JavaScript / TypeScript', () => {
    const code = `import a from './a.js';\nimport './side';\nexport { x } from "../x";\nconst b = require('../../b');\nimport fs from 'fs';\nconst m = await import('/abs');\nimport type { T } from './types.ts';`;
    expect(extractImports('javascript', code).map((i) => [i.specifier, i.line])).toEqual([
      ['./a.js', 1], ['./side', 2], ['./types.ts', 7], ['../x', 3], ['../../b', 4], ['/abs', 6],
    ]);
    expect(extractImports('typescript', "import x from 'lodash'")).toEqual([]);
  });

  it('finds relative imports in Python and ignores plain modules', () => {
    const code = 'from .utils import x\nfrom ..pkg.mod import y\n\n\nfrom ... import z\nimport os, sys\nimport json';
    expect(extractImports('python', code)).toEqual([
      { specifier: '.utils', path: 'utils', line: 1 },
      { specifier: '..pkg.mod', path: '../pkg/mod', line: 2 },
      { specifier: '...', path: '../..', line: 5 },
    ]);
  });

  it('finds quoted includes in C/C++ only', () => {
    const code = '#include <stdio.h>\n#include "lib/x.h"\n  # include "../../../etc/passwd"\n#include <vector>';
    expect(extractImports('c', code).map((i) => i.specifier)).toEqual(['lib/x.h', '../../../etc/passwd']);
    expect(extractImports('cpp', code).length).toBe(2);
  });

  it('handles PHP, Ruby, Bash, Perl, Lua, R, Rust and Go', () => {
    expect(extractImports('php', "require_once __DIR__ . '/lib/a.php';\ninclude('../x.php');\nrequire 'vendor/autoload.php';").map((i) => i.path)).toEqual(['../x.php', 'vendor/autoload.php', './lib/a.php']);
    expect(extractImports('ruby', "require_relative 'lib/a'\nrequire 'json'\nrequire './b.rb'\nload 'c.rb'").map((i) => i.specifier)).toEqual(['lib/a', './b.rb', 'c.rb']);
    expect(extractImports('bash', 'source ./lib.sh\n. "../x.sh"\nsource /etc/profile\necho hi').map((i) => i.specifier)).toEqual(['./lib.sh', '../x.sh', '/etc/profile']);
    expect(extractImports('perl', 'require "./a.pl";\ndo "../b.pl";\nuse lib "../lib";\nuse strict;').map((i) => i.specifier)).toEqual(['./a.pl', '../b.pl', '../lib']);
    expect(extractImports('lua', 'local a = require("lib/a")\nrequire "json"\ndofile("../x.lua")').map((i) => i.specifier)).toEqual(['lib/a', '../x.lua']);
    expect(extractImports('r', 'source("utils.R")\nsys.source("../x.R")\nlibrary(stats)').map((i) => i.specifier)).toEqual(['utils.R', '../x.R']);
    expect(extractImports('rust', '#[path = "../secret.rs"]\nmod s;\nmod ok;\nlet t = include_str!("../../x.txt");').map((i) => i.specifier)).toEqual(['../secret.rs', '../../x.txt']);
    expect(extractImports('go', 'import "fmt"\nimport (\n  "os"\n  "../evil"\n)').map((i) => i.specifier)).toEqual(['../evil']);
    expect(extractImports('java', 'import java.util.List;')).toEqual([]);
    expect(extractImports('unknown', 'x')).toEqual([]);
    expect(extractImports('c', null)).toEqual([]);
  });
});

describe('scanWorkspace', () => {
  it('flags imports that escape the workspace and counts the rest', () => {
    const files = [
      { path: 'src/main.py', content: 'from ..shared import x\nfrom .util import y' }, // ..shared -> "shared" at the root: fine
      { path: 'src/util.py', content: 'from ...outside import z' },
      { path: 'main.c', content: '#include "lib/ok.h"\n#include "/etc/passwd"' },
      { path: 'index.js', content: "require('../../other-workspace/secret')" },
      { path: 'README.md', content: 'not code ../../x' },
    ];
    const { violations, imports } = scanWorkspace(files);
    expect(imports).toBe(6);
    expect(violations).toEqual([
      { file: 'src/util.py', line: 1, specifier: '...outside', reason: 'escapes the workspace' },
      { file: 'main.c', line: 2, specifier: '/etc/passwd', reason: 'absolute paths are not allowed' },
      { file: 'index.js', line: 1, specifier: '../../other-workspace/secret', reason: 'escapes the workspace' },
    ]);
    expect(describeViolations(violations).split('\n')[0]).toBe('src/util.py:1 imports "...outside" – escapes the workspace');
  });

  it('accepts a clean workspace', () => {
    expect(scanWorkspace([{ path: 'a/b.js', content: "import x from '../c.js'" }, { path: 'c.js', content: '' }])).toEqual({ violations: [], imports: 1 });
  });
});
