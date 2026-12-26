/** Editor configuration for every language the playground supports. */
export const LANGUAGES = [
  {
    id: 'c',
    label: 'C',
    short: 'C',
    mode: 'c_cpp',
    color: '#06b6d4',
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
    mode: 'c_cpp',
    color: '#6366f1',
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
    mode: 'python',
    color: '#3b82f6',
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
    label: 'Node.js',
    short: 'JS',
    mode: 'javascript',
    color: '#22c55e',
    sample: `const greet = (name) => \`Hello, \${name}!\`;

const users = ['Ada', 'Linus', 'Grace'];
for (const user of users) {
  console.log(greet(user));
}
console.log('Running on', process.version);
`,
  },
  {
    id: 'php',
    label: 'PHP',
    short: 'PHP',
    mode: 'php',
    color: '#8b5cf6',
    sample: `<?php
$langs = ["C", "C++", "Python", "Node.js", "PHP"];
foreach ($langs as $i => $lang) {
    echo ($i + 1) . ". " . $lang . PHP_EOL;
}
`,
  },
];

export const DEFAULT_LANGUAGE = 'python';

export const EDITOR_THEMES = [
  { id: 'one_dark', label: 'One Dark' },
  { id: 'dracula', label: 'Dracula' },
  { id: 'monokai', label: 'Monokai' },
  { id: 'nord_dark', label: 'Nord Dark' },
  { id: 'tomorrow_night', label: 'Tomorrow Night' },
  { id: 'solarized_dark', label: 'Solarized Dark' },
  { id: 'solarized_light', label: 'Solarized Light' },
  { id: 'xcode', label: 'Xcode' },
  { id: 'github', label: 'GitHub' },
  { id: 'eclipse', label: 'Eclipse' },
  { id: 'kr_theme', label: 'KR Theme' },
];

export const FONT_SIZES = [12, 14, 16, 18, 20, 24];

export function getLanguage(id) {
  return LANGUAGES.find((language) => language.id === id) ?? LANGUAGES.find((l) => l.id === DEFAULT_LANGUAGE);
}
