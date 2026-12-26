/**
 * Starter workspaces. Each one demonstrates importing a sibling module with a
 * relative path so users see the folder-structure conventions for the language.
 */
export const TEMPLATES = {
  blank: { label: 'Blank', entry: '', files: [] },
  python: {
    label: 'Python',
    entry: 'main.py',
    files: [
      { path: 'main.py', content: 'from utils.math_helpers import fib, is_prime\n\nprint("fib(10) =", fib(10))\nprint("primes:", [n for n in range(20) if is_prime(n)])\n' },
      { path: 'utils/__init__.py', content: '' },
      { path: 'utils/math_helpers.py', content: 'def fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n\n\ndef is_prime(n):\n    if n < 2:\n        return False\n    return all(n % d for d in range(2, int(n ** 0.5) + 1))\n' },
    ],
  },
  javascript: {
    label: 'JavaScript (Node.js)',
    entry: 'index.js',
    files: [
      { path: 'index.js', content: "const { greet } = require('./lib/greet');\nconst stats = require('./lib/stats');\n\nconsole.log(greet('xcode'));\nconsole.log('mean of 1..5 =', stats.mean([1, 2, 3, 4, 5]));\n" },
      { path: 'lib/greet.js', content: "module.exports.greet = (name) => `Hello, ${name}!`;\n" },
      { path: 'lib/stats.js', content: 'exports.mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;\n' },
    ],
  },
  typescript: {
    label: 'TypeScript',
    entry: 'src/main.ts',
    files: [
      { path: 'src/main.ts', content: "import { Stack } from './structures/stack.ts';\n\nconst stack = new Stack<number>();\n[1, 2, 3].forEach((n) => stack.push(n));\nconsole.log('popped', stack.pop(), 'size', stack.size);\n" },
      { path: 'src/structures/stack.ts', content: 'export class Stack<T> {\n  private items: T[] = [];\n  push(item: T): void {\n    this.items.push(item);\n  }\n  pop(): T | undefined {\n    return this.items.pop();\n  }\n  get size(): number {\n    return this.items.length;\n  }\n}\n' },
    ],
  },
  c: {
    label: 'C',
    entry: 'main.c',
    files: [
      { path: 'main.c', content: '#include <stdio.h>\n#include "lib/mathx.h"\n\nint main(void) {\n    printf("square(7) = %d\\n", square(7));\n    return 0;\n}\n' },
      { path: 'lib/mathx.h', content: '#ifndef MATHX_H\n#define MATHX_H\nint square(int x);\n#endif\n' },
      { path: 'lib/mathx.c', content: '#include "mathx.h"\n\nint square(int x) { return x * x; }\n' },
    ],
  },
  cpp: {
    label: 'C++',
    entry: 'main.cpp',
    files: [
      { path: 'main.cpp', content: '#include <iostream>\n#include "shapes/circle.hpp"\n\nint main() {\n    Circle c(2.0);\n    std::cout << "area = " << c.area() << std::endl;\n    return 0;\n}\n' },
      { path: 'shapes/circle.hpp', content: '#pragma once\n\nclass Circle {\npublic:\n    explicit Circle(double r);\n    double area() const;\nprivate:\n    double radius;\n};\n' },
      { path: 'shapes/circle.cpp', content: '#include "circle.hpp"\n\nCircle::Circle(double r) : radius(r) {}\ndouble Circle::area() const { return 3.14159265 * radius * radius; }\n' },
    ],
  },
  java: {
    label: 'Java',
    entry: 'Main.java',
    files: [
      { path: 'Main.java', content: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println(Greeter.greet("xcode"));\n    }\n}\n' },
      { path: 'Greeter.java', content: 'public class Greeter {\n    static String greet(String name) {\n        return "Hello, " + name + " from Java!";\n    }\n}\n' },
    ],
  },
};

export const TEMPLATE_IDS = Object.keys(TEMPLATES);
