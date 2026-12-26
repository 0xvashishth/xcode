/**
 * Editor configuration for every language the playground supports.
 * Runtime availability comes from the API (`/api/languages`); this file only
 * holds UI concerns: Monaco language id, sample program and accent colour.
 */
export const LANGUAGES = [
  {
    id: 'c',
    label: 'C',
    short: 'C',
    monaco: 'c',
    color: '#5fa8d3',
    sample: `#include <stdio.h>

int main(void) {
    char name[64];
    printf("What's your name? ");
    if (scanf("%63s", name) == 1) {
        printf("Hello, %s! Welcome to xcode.\\n", name);
    } else {
        printf("Hello, world! Welcome to xcode.\\n");
    }
    return 0;
}
`,
  },
  {
    id: 'cpp',
    label: 'C++',
    short: 'C++',
    monaco: 'cpp',
    color: '#7b8cde',
    sample: `#include <iostream>
#include <vector>
#include <numeric>

int main() {
    std::vector<int> nums{1, 2, 3, 4, 5};
    int total = std::accumulate(nums.begin(), nums.end(), 0);
    std::cout << "Sum of 1..5 = " << total << std::endl;
    return 0;
}
`,
  },
  {
    id: 'python',
    label: 'Python',
    short: 'PY',
    monaco: 'python',
    color: '#5b9bd5',
    sample: `def fib(n):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b

print("Fibonacci:", list(fib(10)))
`,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    short: 'JS',
    monaco: 'javascript',
    color: '#e3c14a',
    sample: `const greet = (name) => \`Hello, \${name}!\`;

const users = ['Ada', 'Linus', 'Grace'];
for (const user of users) {
  console.log(greet(user));
}
console.log('Running on Node', process.version);
`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    short: 'TS',
    monaco: 'typescript',
    color: '#5a8dee',
    sample: `interface Language {
  name: string;
  compiled: boolean;
}

const languages: Language[] = [
  { name: 'TypeScript', compiled: false },
  { name: 'Rust', compiled: true },
];

function describe(lang: Language): string {
  return \`\${lang.name} is \${lang.compiled ? 'compiled' : 'interpreted'}\`;
}

languages.forEach((lang) => console.log(describe(lang)));
`,
  },
  {
    id: 'php',
    label: 'PHP',
    short: 'PHP',
    monaco: 'php',
    color: '#8a7fd6',
    sample: `<?php
$langs = ["C", "C++", "Python", "Node.js", "PHP"];
foreach ($langs as $i => $lang) {
    echo ($i + 1) . ". " . $lang . PHP_EOL;
}
`,
  },
  {
    id: 'java',
    label: 'Java',
    short: 'JV',
    monaco: 'java',
    color: '#e08a4a',
    sample: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner in = new Scanner(System.in);
        String name = in.hasNextLine() ? in.nextLine().trim() : "world";
        System.out.println("Hello, " + (name.isEmpty() ? "world" : name) + " from Java!");
    }
}
`,
  },
  {
    id: 'go',
    label: 'Go',
    short: 'GO',
    monaco: 'go',
    color: '#4fb3d9',
    sample: `package main

import "fmt"

func main() {
    for i := 1; i <= 5; i++ {
        fmt.Printf("%d squared is %d\\n", i, i*i)
    }
}
`,
  },
  {
    id: 'rust',
    label: 'Rust',
    short: 'RS',
    monaco: 'rust',
    color: '#d9895b',
    sample: `fn main() {
    let numbers = vec![1, 2, 3, 4, 5];
    let squares: Vec<i32> = numbers.iter().map(|n| n * n).collect();
    println!("Squares: {:?}", squares);
}
`,
  },
  {
    id: 'ruby',
    label: 'Ruby',
    short: 'RB',
    monaco: 'ruby',
    color: '#d95f5f',
    sample: `def greet(name)
  "Hello, #{name}!"
end

%w[Ada Linus Grace].each { |n| puts greet(n) }
`,
  },
  {
    id: 'bash',
    label: 'Bash',
    short: 'SH',
    monaco: 'shell',
    color: '#6fbf73',
    sample: `#!/usr/bin/env bash
set -euo pipefail

for i in 1 2 3; do
  echo "Iteration $i"
done
echo "Done on $(uname -s)"
`,
  },
  {
    id: 'perl',
    label: 'Perl',
    short: 'PL',
    monaco: 'perl',
    color: '#6c8ebf',
    sample: `use strict;
use warnings;

my @names = ("Ada", "Linus", "Grace");
print "Hello, $_!\\n" for @names;
`,
  },
  {
    id: 'lua',
    label: 'Lua',
    short: 'LUA',
    monaco: 'lua',
    color: '#5d7bd3',
    sample: `local function factorial(n)
  if n <= 1 then return 1 end
  return n * factorial(n - 1)
end

for i = 1, 5 do
  print(i .. "! = " .. factorial(i))
end
`,
  },
  {
    id: 'r',
    label: 'R',
    short: 'R',
    monaco: 'r',
    color: '#4c8dd9',
    sample: `values <- c(4, 8, 15, 16, 23, 42)
cat("Mean:", mean(values), "\\n")
cat("Standard deviation:", round(sd(values), 2), "\\n")
`,
  },
];

export const DEFAULT_LANGUAGE = 'python';

export const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20, 22, 24];

export function getLanguage(id) {
  return LANGUAGES.find((language) => language.id === id) ?? LANGUAGES.find((l) => l.id === DEFAULT_LANGUAGE);
}

/** Languages whose diagnostics come from Monaco itself rather than the server. */
export function hasNativeDiagnostics(id) {
  return id === 'javascript' || id === 'typescript';
}

/** File extensions (lower-case) → language id, mirroring the server registry. */
export const EXTENSION_LANGUAGES = {
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
  py: 'python',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', mts: 'typescript',
  php: 'php',
  java: 'java',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  sh: 'bash', bash: 'bash',
  pl: 'perl', pm: 'perl',
  lua: 'lua',
  r: 'r',
};

const EXTRA_MONACO = { json: 'json', md: 'markdown', html: 'html', css: 'css', txt: 'plaintext', yml: 'yaml', yaml: 'yaml', xml: 'xml', sql: 'sql' };

/** Language config for a workspace file path (null for non-code files). */
export function languageForPath(path) {
  const base = String(path ?? '').split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  if (i <= 0) return null;
  const id = EXTENSION_LANGUAGES[base.slice(i + 1).toLowerCase()];
  return id ? LANGUAGES.find((l) => l.id === id) : null;
}

/** Monaco language id for any file (falls back to plaintext). */
export function monacoLanguageForPath(path) {
  const language = languageForPath(path);
  if (language) return language.monaco;
  const ext = String(path ?? '').split('.').pop()?.toLowerCase() ?? '';
  return EXTRA_MONACO[ext] ?? 'plaintext';
}

/** Can this file be executed as an entry point? */
export function isRunnable(path) {
  return languageForPath(path) !== null;
}
