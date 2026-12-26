/**
 * Completion providers for languages that do not ship a language service.
 * Keywords and built-ins are pulled from Monaco's own Monarch definitions at
 * runtime (so they always match the highlighter) and combined with a small
 * set of hand-written snippets per language.
 */

export const SNIPPETS = {
  c: [
    { label: 'main', detail: 'main() function', body: 'int main(void) {\n\t${1:/* code */}\n\treturn 0;\n}' },
    { label: 'for', detail: 'for loop', body: 'for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}' },
    { label: 'printf', detail: 'print formatted', body: 'printf("${1:%d}\\n", ${2:value});' },
    { label: 'include', detail: '#include', body: '#include <${1:stdio.h}>' },
  ],
  cpp: [
    { label: 'main', detail: 'main() function', body: 'int main() {\n\t${1:/* code */}\n\treturn 0;\n}' },
    { label: 'for', detail: 'for loop', body: 'for (int ${1:i} = 0; $1 < ${2:n}; ++$1) {\n\t$0\n}' },
    { label: 'cout', detail: 'print to stdout', body: 'std::cout << ${1:value} << std::endl;' },
    { label: 'include', detail: '#include', body: '#include <${1:iostream}>' },
    { label: 'vector', detail: 'std::vector', body: 'std::vector<${1:int}> ${2:v};' },
  ],
  python: [
    { label: 'def', detail: 'function', body: 'def ${1:name}(${2:args}):\n\t${0:pass}' },
    { label: 'class', detail: 'class', body: 'class ${1:Name}:\n\tdef __init__(self${2:, args}):\n\t\t$0' },
    { label: 'for', detail: 'for loop', body: 'for ${1:item} in ${2:iterable}:\n\t$0' },
    { label: 'main', detail: 'main guard', body: 'if __name__ == "__main__":\n\t${0:main()}' },
    { label: 'input', detail: 'read a line from stdin', body: '${1:value} = input()' },
  ],
  php: [
    { label: 'php', detail: 'open tag', body: '<?php\n$0' },
    { label: 'function', detail: 'function', body: 'function ${1:name}(${2:\\$args}) {\n\t$0\n}' },
    { label: 'foreach', detail: 'foreach loop', body: 'foreach (${1:\\$items} as ${2:\\$item}) {\n\t$0\n}' },
    { label: 'echo', detail: 'echo', body: 'echo ${1:"text"} . PHP_EOL;' },
  ],
  java: [
    { label: 'main', detail: 'Main class with main()', body: 'public class Main {\n\tpublic static void main(String[] args) {\n\t\t$0\n\t}\n}' },
    { label: 'sout', detail: 'System.out.println', body: 'System.out.println(${1:"text"});' },
    { label: 'for', detail: 'for loop', body: 'for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}' },
    { label: 'scanner', detail: 'read stdin', body: 'Scanner ${1:sc} = new Scanner(System.in);' },
  ],
  go: [
    { label: 'main', detail: 'package main', body: 'package main\n\nimport "fmt"\n\nfunc main() {\n\t$0\n}' },
    { label: 'func', detail: 'function', body: 'func ${1:name}(${2:args}) ${3:error} {\n\t$0\n}' },
    { label: 'for', detail: 'for loop', body: 'for ${1:i} := 0; $1 < ${2:n}; $1++ {\n\t$0\n}' },
    { label: 'println', detail: 'fmt.Println', body: 'fmt.Println(${1:value})' },
  ],
  rust: [
    { label: 'main', detail: 'fn main', body: 'fn main() {\n\t$0\n}' },
    { label: 'fn', detail: 'function', body: 'fn ${1:name}(${2:args}) -> ${3:()} {\n\t$0\n}' },
    { label: 'println', detail: 'println!', body: 'println!("${1:{\\}}", ${2:value});' },
    { label: 'for', detail: 'for loop', body: 'for ${1:item} in ${2:iter} {\n\t$0\n}' },
  ],
  ruby: [
    { label: 'def', detail: 'method', body: 'def ${1:name}(${2:args})\n\t$0\nend' },
    { label: 'each', detail: 'each block', body: '${1:items}.each do |${2:item}|\n\t$0\nend' },
    { label: 'puts', detail: 'puts', body: 'puts ${1:"text"}' },
  ],
  bash: [
    { label: 'shebang', detail: '#!/usr/bin/env bash', body: '#!/usr/bin/env bash\nset -euo pipefail\n$0' },
    { label: 'for', detail: 'for loop', body: 'for ${1:item} in ${2:list}; do\n\t$0\ndone' },
    { label: 'if', detail: 'if statement', body: 'if [[ ${1:condition} ]]; then\n\t$0\nfi' },
    { label: 'function', detail: 'function', body: '${1:name}() {\n\t$0\n}' },
  ],
  perl: [
    { label: 'sub', detail: 'subroutine', body: 'sub ${1:name} {\n\tmy (${2:\\$arg}) = @_;\n\t$0\n}' },
    { label: 'foreach', detail: 'foreach loop', body: 'foreach my ${1:\\$item} (${2:@list}) {\n\t$0\n}' },
    { label: 'print', detail: 'print line', body: 'print "${1:text}\\n";' },
  ],
  lua: [
    { label: 'function', detail: 'function', body: 'function ${1:name}(${2:args})\n\t$0\nend' },
    { label: 'for', detail: 'numeric for', body: 'for ${1:i} = ${2:1}, ${3:n} do\n\t$0\nend' },
    { label: 'print', detail: 'print', body: 'print(${1:value})' },
  ],
  r: [
    { label: 'function', detail: 'function', body: '${1:name} <- function(${2:args}) {\n\t$0\n}' },
    { label: 'for', detail: 'for loop', body: 'for (${1:i} in ${2:1:n}) {\n\t$0\n}' },
    { label: 'cat', detail: 'print', body: 'cat(${1:value}, "\\n")' },
  ],
};

/** Languages whose IntelliSense is provided by Monaco's TypeScript service. */
export const NATIVE_INTELLISENSE = new Set(['javascript', 'typescript']);

const KEYWORD_FIELDS = ['keywords', 'typeKeywords', 'builtins', 'builtinFunctions', 'builtinVariables', 'constants', 'operators'];

const definitionCache = new Map();

/** Load Monaco's Monarch definition for a language (cached). */
export async function loadLanguageDefinition(monaco, languageId) {
  if (definitionCache.has(languageId)) return definitionCache.get(languageId);
  const entry = monaco.languages.getLanguages().find((l) => l.id === languageId);
  const promise = (async () => {
    if (!entry || typeof entry.loader !== 'function') return null;
    try {
      const mod = await entry.loader();
      return mod?.language ?? null;
    } catch {
      return null;
    }
  })();
  definitionCache.set(languageId, promise);
  return promise;
}

/** Collect unique word-like tokens from a Monarch definition. */
export function keywordsFrom(definition) {
  const words = new Set();
  if (!definition) return [];
  for (const field of KEYWORD_FIELDS) {
    const list = definition[field];
    if (!Array.isArray(list)) continue;
    for (const word of list) {
      if (typeof word === 'string' && /^[A-Za-z_$][\w$]*$/.test(word)) words.add(word);
    }
  }
  return [...words].sort();
}

/** Build suggestions for a language given the current word prefix and range. */
export function buildSuggestions(monaco, languageId, keywords, range, prefix = '') {
  const lower = prefix.toLowerCase();
  const matches = (label) => !lower || label.toLowerCase().startsWith(lower);
  const snippets = (SNIPPETS[languageId] ?? []).filter((s) => matches(s.label)).map((s) => ({
    label: s.label,
    kind: monaco.languages.CompletionItemKind.Snippet,
    detail: s.detail,
    insertText: s.body,
    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    sortText: `0${s.label}`,
    range,
  }));
  const words = keywords.filter(matches).map((word) => ({
    label: word,
    kind: monaco.languages.CompletionItemKind.Keyword,
    insertText: word,
    sortText: `1${word}`,
    range,
  }));
  return [...snippets, ...words];
}

let registered = false;

/** Register keyword + snippet completion for every non-TS language (idempotent). */
export function registerCompletions(monaco, languageIds) {
  if (registered) return;
  registered = true;
  for (const languageId of languageIds) {
    if (NATIVE_INTELLISENSE.has(languageId)) continue;
    monaco.languages.registerCompletionItemProvider(languageId, {
      triggerCharacters: [],
      async provideCompletionItems(model, position) {
        const definition = await loadLanguageDefinition(monaco, languageId);
        const keywords = keywordsFrom(definition);
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        return { suggestions: buildSuggestions(monaco, languageId, keywords, range, word.word) };
      },
    });
  }
}

/** Test hook: allow re-registration in a fresh environment. */
export function resetCompletionRegistry() {
  registered = false;
  definitionCache.clear();
}
